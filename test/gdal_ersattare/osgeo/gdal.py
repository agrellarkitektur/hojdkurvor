# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""Ersättare för GDAL (osgeo.gdal) ovanpå rasterio, bara det make_dtm.py och make_orto.py använder. apt-get når inte
paketförråden i testmiljön (vanlig http genom proxyn), så GDAL går inte att installera där. Kör med
PYTHONPATH=test/gdal_ersattare när GDAL saknas; se Testmiljön i docs/OVERLAMNING.md."""
import numpy as np, rasterio
from rasterio.transform import Affine
GDT_Float32 = 'float32'; GDT_Byte = 'uint8'
def UseExceptions(): pass
class _Band:
    def __init__(self, ds, i): self.ds, self.i = ds, i
    def WriteArray(self, a, x=0, y=0): self.ds.data[self.i, y:y + a.shape[0], x:x + a.shape[1]] = a
    def SetNoDataValue(self, v): self.ds.nodata = v
    def ReadAsArray(self, x=0, y=0, w=None, h=None):
        if self.ds.path:
            with rasterio.open(self.ds.path) as r:
                return r.read(self.i + 1, window=((y, y + h), (x, x + w)))
        return self.ds.data[self.i, y:y + h, x:x + w]
class _DS:
    def __init__(self, w, h, n, dt, path=None):
        self.data = np.zeros((n, h, w), dtype=dt) if path is None else None
        self.gt = None; self.crs = None; self.nodata = None; self.path = path
    def SetGeoTransform(self, gt): self.gt = gt
    def GetGeoTransform(self): return self.gt
    def SetSpatialRef(self, s): self.crs = 'EPSG:%d' % s.epsg
    def SetProjection(self, p): self.crs = p
    def GetRasterBand(self, i): return _Band(self, i - 1)
class _Drv:
    def Create(self, _, w, h, n, dt): return _DS(w, h, n, dt)
def GetDriverByName(n): return _Drv()
def Open(path):
    with rasterio.open(path) as r:
        ds = _DS(r.width, r.height, r.count, r.dtypes[0], path=path)
        t = r.transform; ds.gt = (t.c, t.a, t.b, t.f, t.d, t.e)
    return ds
def Translate(path, ds, format='COG', creationOptions=()):
    opts = {}
    for o in creationOptions:
        k, v = o.split('=', 1); opts[k.lower()] = v
    n, h, w = ds.data.shape
    gt = ds.gt
    tr = Affine(gt[1], gt[2], gt[0], gt[4], gt[5], gt[3])
    with rasterio.open(path, 'w', driver='COG', width=w, height=h, count=n, dtype=ds.data.dtype, crs=ds.crs, transform=tr, nodata=ds.nodata, **opts) as d:
        d.write(ds.data)
