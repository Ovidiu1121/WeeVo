"""Anonymous budget (brief §8, §9): PUT/GET /trips/{id}/budget, GET /trips/{id}/budget/status. Step 3."""

from fastapi import APIRouter

router = APIRouter(tags=["budget"])
