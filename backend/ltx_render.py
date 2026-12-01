"""LTX-2.5 on Modal: model download, the render function, and the web service
the app calls (start a render, check it, fetch the clip, cancel it).

Deploy the web service (once, and after every change):

    uv run modal deploy ltx_render.py

Terminal checks, run from this folder:

    uv run modal run ltx_render.py::env_check         # cheap GPU check
    uv run modal run ltx_render.py::download_models   # once: ~80 GB into Modal storage
    uv run modal run ltx_render.py::render_test --image ... --audio ... --seconds 3.74 --prompt "..."

Secrets (Modal dashboard or CLI; never in this repo):
    huggingface          HF_TOKEN, to download the gated model files
    24fps-render-token   RENDER_TOKEN, the private token the app sends to the web service
"""


import hmac
import os
import subprocess
import time
from pathlib import Path

import modal
import modal.exception

APP_NAME = "24fps-ltx"
LTX2_COMMIT = "c3a7efb18256cba2d76cc32f5b47811d7c9ad642"  # Lightricks/LTX-2 main, 2026-11-24
REPO_ID = "Lightricks/LTX-2.5"
MODELS_DIR = "/models"
LTX_DIR = f"{MODELS_DIR}/ltx-2.5"
RENDERS_DIR = "/renders"
# The built app, served by this same service so the browser and the service
# share one address and no CORS rule is needed (docs/flow.md, decision 59).
SITE_DIR = "/site"
WEB_DIST = Path(__file__).parent.parent / "web" / "dist"

# Price per second, from modal.com/pricing (2026-11-28). Used by the cost meter.
GPU = "H200"
GPU_PRICE_PER_SECOND = {"H100": 0.001097, "H200": 0.001261, "B200": 0.001736}
# Denoising steps in stage 1. The LTX CLI's own default; more means better
# and slower. Stage 2 refines on its own distilled schedule either way.
DEFAULT_STEPS = 30
# A hung render holds the GPU until this runs out: about $1.50 at 20 minutes on
# an H200 (docs/flow.md, decision 46). Raise it if a large size needs longer.
RENDER_TIMEOUT_SECONDS = 20 * 60

# Files for the two-stage pipelines (about 80 GB in total).
MODEL_FILES = {
    "transformer": "diffusion_models/ltx-2.5-22b-dev-transformer-bf16.safetensors",
    "distilled_lora": "loras/ltx-2.5-22b-distilled-lora-450-bf16.safetensors",
    "text_encoder": "text_encoders/gemma4-12b-with-proj-ltx-2.5-bf16.safetensors",
    "video_vae": "vae/ltx-2.5-video-vae-bf16.safetensors",
    "audio_vae": "vae/ltx-2.5-audio-vae-bf16.safetensors",
    "spatial_upsampler": "latent_upscale_models/ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors",
}

app = modal.App(APP_NAME)
models_volume = modal.Volume.from_name("ltx-models", create_if_missing=True)
# Finished clips, kept so the app can fetch them by job ID (even after a reload).
renders_volume = modal.Volume.from_name("24fps-renders", create_if_missing=True)
# Job ID -> state, start time, and the result once done.
jobs = modal.Dict.from_name("24fps-jobs", create_if_missing=True)

download_image = modal.Image.debian_slim(python_version="3.12").pip_install(
    "huggingface_hub[hf_xet]>=0.34"
)

render_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("git", "ffmpeg")
    .pip_install("uv")
    .run_commands(
        "git clone https://github.com/Lightricks/LTX-2.git /opt/LTX-2",
        f"cd /opt/LTX-2 && git checkout {LTX2_COMMIT}",
        "cd /opt/LTX-2 && UV_PYTHON=python3.12 uv sync --no-dev",
    )
)

api_image = modal.Image.debian_slim(python_version="3.12").pip_install("fastapi[standard]>=0.115")
# Built by `npm run build:hosted` in web/, which leaves the render token out of
# the bundle and stamps the folder. No folder at all is fine: the service then
# answers only the app running on localhost, exactly as it did before. A folder
# without the stamp came from a plain `npm run build`, which bakes the token
# into the JavaScript, so deploying it would hand the token to everyone.
HOSTED_STAMP = "hosted-build.json"
if WEB_DIST.is_dir():
    if not (WEB_DIST / HOSTED_STAMP).is_file():
        raise RuntimeError(
            f"{WEB_DIST} has no {HOSTED_STAMP}, so it was built with `npm run build`, "
            "which bakes the render token into the JavaScript. Run `npm run build:hosted` "
            "in web/ before deploying, or delete web/dist to deploy the service alone."
        )
    api_image = api_image.add_local_dir(WEB_DIST, remote_path=SITE_DIR)


# --------------------------------------------------------------------------- models


@app.function(
    image=download_image,
    volumes={MODELS_DIR: models_volume},
    secrets=[modal.Secret.from_name("huggingface")],
    timeout=3 * 60 * 60,
    cpu=4,
)
def download() -> dict[str, float]:
    """Copy the model files into the `ltx-models` volume. Skips files already there."""
    from huggingface_hub import hf_hub_download

    os.environ.setdefault("HF_XET_HIGH_PERFORMANCE", "1")
    sizes: dict[str, float] = {}
    for name, filename in MODEL_FILES.items():
        target = Path(LTX_DIR) / filename
        if target.exists():
            print(f"have  {filename}")
        else:
            print(f"fetch {filename}")
            hf_hub_download(repo_id=REPO_ID, filename=filename, local_dir=LTX_DIR, token=os.environ["HF_TOKEN"])
            models_volume.commit()
        sizes[name] = round(target.stat().st_size / 1e9, 2)
    return sizes


# --------------------------------------------------------------------------- render


@app.function(
    image=render_image,
    gpu=GPU,
    volumes={MODELS_DIR: models_volume, RENDERS_DIR: renders_volume},
    timeout=RENDER_TIMEOUT_SECONDS,
    scaledown_window=2,
)
def render(
    image_bytes: bytes,
    image_name: str,
    prompt: str,
    width: int,
    height: int,
    num_frames: int,
    audio_bytes: bytes | None = None,
    audio_name: str | None = None,
    seed: int = 42,
    frame_rate: int = 24,
    steps: int = DEFAULT_STEPS,
    shot_id: str = "",
    extra_args: list[str] | None = None,
    reference_bytes: bytes | None = None,
) -> dict:
    """Render one clip from a first frame, a prompt and (optionally) a voice line.

    With a voice line: audio-to-video, so the on-screen speaker's lips follow it.
    Without: image-to-video, and the edit adds any voice afterwards.
    `reference_bytes` is a sheet of the characters whose faces are seen in the
    shot. It is placed as a guide just before frame 0: the model looks at it but
    it is never a frame of the clip. It works together with their look in the
    prompt, not instead of it (docs/flow.md, decision 45).
    The clip is written to the renders volume as <job id>.mp4.
    """
    started = time.time()
    job_id = modal.current_function_call_id() or f"local-{int(started)}"
    work = Path("/tmp/job")
    work.mkdir(parents=True, exist_ok=True)

    # Scale and crop the first frame to exactly the render size.
    raw_image = work / image_name
    raw_image.write_bytes(image_bytes)
    image_path = work / "first_frame.png"
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(raw_image), "-vf",
         f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height}",
         str(image_path)],
        check=True,
    )

    m = {k: f"{LTX_DIR}/{v}" for k, v in MODEL_FILES.items()}
    out_path = work / "out.mp4"
    common = [
        "--transformer-path", m["transformer"],
        "--text-encoder-path", m["text_encoder"],
        "--video-vae-path", m["video_vae"],
        "--audio-vae-path", m["audio_vae"],
        "--spatial-upsampler-path", m["spatial_upsampler"],
        "--distilled-lora", m["distilled_lora"],
        # PATH FRAME_IDX STRENGTH [CRF]; 0 is lossless, so the one frame the
        # whole shot is built on isn't squashed before the model sees it.
        "--image", str(image_path), "0", "1.0", "0",
        "--prompt", prompt,
        "--width", str(width),
        "--height", str(height),
        "--num-frames", str(num_frames),
        "--frame-rate", str(frame_rate),
        "--num-inference-steps", str(steps),
        "--seed", str(seed),
        "--output-path", str(out_path),
    ]

    if reference_bytes:
        sheet = work / "character_sheet.png"
        sheet.write_bytes(reference_bytes)
        common += ["--image", str(sheet), "-1", "1.0", "guide"]

    if audio_bytes:
        # The LTX-2.5 audio encoder expects stereo; the voice lines are mono MP3s.
        raw_audio = work / (audio_name or "voice.mp3")
        raw_audio.write_bytes(audio_bytes)
        stereo = work / "voice_stereo.wav"
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", str(raw_audio), "-ac", "2", "-ar", "48000", str(stereo)],
            check=True,
        )
        cmd = ["/opt/LTX-2/.venv/bin/python", "-m", "ltx_pipelines.a2vid_two_stage", *common, "--audio-path", str(stereo)]
        mode = "voice-in"
    else:
        cmd = ["/opt/LTX-2/.venv/bin/python", "-m", "ltx_pipelines.ti2vid_two_stages", *common]
        mode = "no-voice"

    proc = subprocess.run([*cmd, *(extra_args or [])], cwd="/opt/LTX-2", capture_output=True, text=True)
    seconds = round(time.time() - started, 1)
    cost = round(seconds * GPU_PRICE_PER_SECOND[GPU], 4)
    log_tail = (proc.stdout + "\n" + proc.stderr)[-4000:]

    if proc.returncode != 0 or not out_path.exists():
        result = {"state": "failed", "seconds": seconds, "cost_usd": cost, "gpu": GPU, "error": log_tail[-1500:]}
    else:
        Path(RENDERS_DIR, f"{job_id}.mp4").write_bytes(out_path.read_bytes())
        renders_volume.commit()
        result = {"state": "done", "seconds": seconds, "cost_usd": cost, "gpu": GPU, "mode": mode}

    entry = jobs.get(job_id) or {}
    if entry.get("state") != "stopped":
        jobs[job_id] = {**entry, **result, "shot_id": shot_id}
    return result


# --------------------------------------------------------------------------- web service


@app.function(
    image=api_image,
    secrets=[modal.Secret.from_name("24fps-render-token")],
    volumes={RENDERS_DIR: renders_volume},
)
@modal.asgi_app(label="24fps-render")
def api():
    """The app's render service. Every request needs `Authorization: Bearer <RENDER_TOKEN>`.

    Handlers are plain functions (FastAPI runs them in a thread) because they
    call Modal's blocking interface.
    """
    from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import Response

    web = FastAPI(title="24fps render service")
    origins = os.environ.get("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    web.add_middleware(
        CORSMiddleware,
        allow_origins=[o.strip() for o in origins if o.strip()],
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )

    def check_token(authorization: str = Header(default="")) -> None:
        expected = os.environ["RENDER_TOKEN"]
        given = authorization.removeprefix("Bearer ").strip()
        if not given or not hmac.compare_digest(given, expected):
            raise HTTPException(status_code=401, detail="Missing or wrong render token")

    def view(job_id: str) -> dict:
        entry = jobs.get(job_id)
        if entry is None:
            raise HTTPException(status_code=404, detail="Unknown job")
        if entry.get("state") == "running":
            elapsed = round(time.time() - entry["started_at"], 1)
            try:
                modal.FunctionCall.from_id(job_id).get(timeout=0)
                entry = jobs.get(job_id) or entry  # finished: the render function wrote the result
            except modal.exception.FunctionTimeoutError:  # killed at the limit; a subclass of the one below
                entry = {**entry, "state": "failed", "seconds": RENDER_TIMEOUT_SECONDS,
                         "cost_usd": round(RENDER_TIMEOUT_SECONDS * GPU_PRICE_PER_SECOND[GPU], 4),
                         "error": f"Stopped at the {RENDER_TIMEOUT_SECONDS // 60}-minute limit"}
                jobs[job_id] = entry
            except (TimeoutError, modal.exception.TimeoutError):  # still running
                return {**entry, "job_id": job_id, "seconds": elapsed,
                        "cost_usd": round(elapsed * GPU_PRICE_PER_SECOND[GPU], 4)}
            except modal.exception.OutputExpiredError:  # finished long ago; the result lives in `jobs`
                entry = jobs.get(job_id) or entry
            except Exception as err:  # the render crashed (e.g. out of memory)
                entry = {**entry, "state": "failed", "seconds": elapsed,
                         "cost_usd": round(elapsed * GPU_PRICE_PER_SECOND[GPU], 4), "error": str(err)[-1500:]}
                jobs[job_id] = entry
        return {**entry, "job_id": job_id}

    @web.post("/renders", dependencies=[Depends(check_token)])
    def start_render(
        image: UploadFile = File(...),
        prompt: str = Form(...),
        width: int = Form(...),
        height: int = Form(...),
        num_frames: int = Form(...),
        shot_id: str = Form(""),
        seed: int = Form(42),
        steps: int = Form(DEFAULT_STEPS),
        audio: UploadFile | None = File(None),
        reference: UploadFile | None = File(None),
    ) -> dict:
        if width % 64 or height % 64:
            raise HTTPException(status_code=422, detail="Width and height must be divisible by 64")
        if num_frames % 8 != 1:
            raise HTTPException(status_code=422, detail="Frame count must be 8k + 1")
        if not 4 <= steps <= 60:
            raise HTTPException(status_code=422, detail="Steps must be between 4 and 60")
        call = render.spawn(
            image_bytes=image.file.read(),
            image_name=image.filename or "frame.png",
            prompt=prompt,
            width=width,
            height=height,
            num_frames=num_frames,
            audio_bytes=audio.file.read() if audio else None,
            audio_name=audio.filename if audio else None,
            seed=seed,
            steps=steps,
            shot_id=shot_id,
            reference_bytes=reference.file.read() if reference else None,
        )
        jobs[call.object_id] = {"state": "running", "started_at": time.time(), "shot_id": shot_id, "gpu": GPU}
        return {"job_id": call.object_id, "state": "running"}

    @web.get("/renders/{job_id}", dependencies=[Depends(check_token)])
    def render_status(job_id: str) -> dict:
        return view(job_id)

    @web.get("/renders/{job_id}/video", dependencies=[Depends(check_token)])
    def render_video(job_id: str) -> Response:
        renders_volume.reload()
        path = Path(RENDERS_DIR, f"{job_id}.mp4")
        if not path.exists():
            raise HTTPException(status_code=404, detail="No clip for this job (yet)")
        return Response(content=path.read_bytes(), media_type="video/mp4")

    @web.post("/renders/{job_id}/cancel", dependencies=[Depends(check_token)])
    def cancel_render(job_id: str) -> dict:
        entry = view(job_id)
        if entry["state"] != "running":
            return entry
        modal.FunctionCall.from_id(job_id).cancel(terminate_containers=True)
        stopped = {**entry, "state": "stopped"}
        stopped.pop("job_id", None)
        jobs[job_id] = stopped
        return {**stopped, "job_id": job_id}

    # Last, so every /renders route above wins over a file of the same name.
    # The app is one page, so html=True serving index.html at "/" is all it needs.
    if Path(SITE_DIR).is_dir():
        from fastapi.staticfiles import StaticFiles

        class SiteFiles(StaticFiles):
            """The app's files, with cache rules a browser can't misread.

            Modal stamps every file as last changed in 1970, and with no
            Cache-Control a browser takes that to mean "keep it for years", so a
            new deploy never showed. The page and anything without a content hash
            in its name are checked with the server on every load (a cheap 304
            when nothing changed); files under assets/ carry a hash, so a new
            build gets new names and they can be kept for good.
            """

            async def get_response(self, path, scope):
                response = await super().get_response(path, scope)
                if path.startswith("assets/"):
                    response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
                else:
                    response.headers["Cache-Control"] = "no-cache"
                return response

        web.mount("/", SiteFiles(directory=SITE_DIR, html=True), name="site")

    return web


# --------------------------------------------------------------------------- terminal checks


@app.function(image=render_image, gpu="L4", timeout=15 * 60)
def check_env() -> dict:
    """Cheap check on a small GPU: the render setup builds, torch sees the GPU, LTX imports."""
    code = (
        "import torch, importlib;"
        "importlib.import_module('ltx_pipelines.a2vid_two_stage');"
        "importlib.import_module('ltx_pipelines.ti2vid_two_stages');"
        "print(torch.__version__, torch.version.cuda, torch.cuda.is_available(),"
        " torch.cuda.get_device_name(0) if torch.cuda.is_available() else '-')"
    )
    proc = subprocess.run(["/opt/LTX-2/.venv/bin/python", "-c", code], cwd="/opt/LTX-2", capture_output=True, text=True)
    driver = subprocess.run(["nvidia-smi", "--query-gpu=driver_version", "--format=csv,noheader"],
                            capture_output=True, text=True).stdout.strip()
    return {"ok": proc.returncode == 0, "driver": driver, "out": proc.stdout.strip(), "err": proc.stderr[-3000:]}


@app.local_entrypoint()
def env_check() -> None:
    print(check_env.remote())


@app.local_entrypoint()
def download_models() -> None:
    started = time.time()
    sizes = download.remote()
    for name, gb in sizes.items():
        print(f"{name:18s} {gb:6.2f} GB")
    print(f"total {sum(sizes.values()):.2f} GB in {time.time() - started:.0f} s")


def frames_for(seconds: float, fps: int = 24) -> int:
    """The smallest 8k + 1 frame count that covers `seconds` at `fps`."""
    needed = -(-int(seconds * fps * 1000) // 1000)  # ceil without float noise
    return ((needed - 1 + 7) // 8) * 8 + 1


@app.local_entrypoint()
def render_test(
    image: str,
    prompt: str,
    audio: str = "",
    seconds: float = 3.0,
    width: int = 1920,
    height: int = 832,
    seed: int = 42,
) -> None:
    started = time.time()
    result = render.remote(
        image_bytes=Path(image).read_bytes(),
        image_name=Path(image).name,
        prompt=prompt,
        width=width,
        height=height,
        num_frames=frames_for(seconds),
        audio_bytes=Path(audio).read_bytes() if audio else None,
        audio_name=Path(audio).name if audio else None,
        seed=seed,
        shot_id="terminal-test",
    )
    print(result)
    print(f"total wall time {time.time() - started:.0f} s (the clip is in the 24fps-renders volume)")
