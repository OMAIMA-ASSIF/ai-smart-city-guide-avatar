"""Fournisseurs de dependances FastAPI : les services sont crees dans main.py (lifespan) et
ranges dans app.state ; les routers les recuperent ici.

    @router.post('/identify')
    async def identify(recognizer = Depends(get_recognizer)): ...
"""

from fastapi import HTTPException, Request


def _get(request: Request, name: str):
    service = getattr(request.app.state, name, None)
    if service is None:
        raise HTTPException(status_code=503, detail=f"Service '{name}' indisponible")
    return service


def get_recognizer(request: Request):  # M1 : build_recognizer(config)
    return _get(request, "recognizer")


def get_retriever(request: Request):  # M2 : build_retriever(config)
    return _get(request, "retriever")


def get_planner(request: Request):  # M3 : build_planner(config)
    return _get(request, "planner")
