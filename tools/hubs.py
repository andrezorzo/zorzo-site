# /// script
# dependencies = ["numpy"]
# ///
"""The brain's hubs: the fixed points of the navigation cards (zorzo-site LLD, "Brain data").

Each hub starts at a point of the normalized brain (x front(-)→back(+), y up) and snaps to the nearest surface
point, pushed out a little so it sits on the surface. build_brain.py places them against the mesh's points; this
script re-places them in the committed brain.json against its own `dust`, with no mesh, and leaves every other
key as it is (a dust point has 3 decimals, so a hub moves under 0.001 brain units from where the mesh puts it).

  uv run tools/hubs.py
"""
import json
from pathlib import Path

import numpy as np

BRAIN = Path(__file__).resolve().parent.parent / "public" / "assets" / "data" / "brain.json"
OUTSIDE = 1.03   # a hub sits this much further out than its surface point
DECIMALS = 4

# (id, region, where the search starts)
HUBS = [
    ("resume",    "frontal",    (-0.92, 0.18, 0.35)),
    ("projects",  "temporal",   (-0.10, -0.36, 0.55)),
    ("how",       "parietal",   (0.10, 0.62, 0.30)),
    ("blog",      "occipital",  (0.82, 0.12, 0.30)),
    ("contact",   "cerebellum", (0.50, -0.62, 0.30)),
    ("built",     "parietal",   (0.45, 0.42, 0.30)),
    ("evaluated", "occipital",  (0.88, -0.22, 0.30)),
]


def place(surface: np.ndarray) -> list[dict]:
    """Each hub at the surface point nearest its start, pushed out by OUTSIDE."""
    def nearest(q):
        return surface[int(np.argmin(np.linalg.norm(surface - np.array(q), axis=1)))]
    return [{"id": h, "region": r, "p": (nearest(q) * OUTSIDE).round(DECIMALS).tolist()} for h, r, q in HUBS]


if __name__ == "__main__":
    data = json.loads(BRAIN.read_text())
    dust = np.array(data["dust"], dtype=float).reshape(-1, 3) / data["q"]
    data["hubs"] = place(dust)
    BRAIN.write_text(json.dumps(data, separators=(",", ":")))
    print(f"wrote {BRAIN}: {len(data['hubs'])} hubs")
