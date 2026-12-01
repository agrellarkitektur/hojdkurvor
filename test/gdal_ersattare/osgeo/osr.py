# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
class SpatialReference:
    def __init__(self): self.epsg = None
    def ImportFromEPSG(self, e): self.epsg = e; return 0
