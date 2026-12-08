"""
main.py - entrypoint server FastAPI untuk local & Vercel
"""

import os

if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("PORT", 8000))
    host = os.environ.get("HOST", "127.0.0.1")
    uvicorn.run("api:app", host=host, port=port, reload=True)
