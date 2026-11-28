"""Smallest possible Modal app: proves the login works.

Run from this folder:
    uv run modal run hello_modal.py

It starts one small CPU machine on Modal for a few seconds.
"""

import modal

app = modal.App("24fps-hello")


@app.function()
def hello(name: str) -> str:
    import platform

    return f"Hello {name}, from Modal (Python {platform.python_version()})"


@app.local_entrypoint()
def main() -> None:
    print(hello.remote("24fps"))
