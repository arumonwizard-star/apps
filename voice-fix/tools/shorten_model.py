# 分離モデルの時間の長さを短くする（先読みの遅れを減らすため）  使い方: patch.py in.onnx out.onnx 128
import sys, onnx, numpy as np
from onnx import numpy_helper as nh
src, dst, T = sys.argv[1], sys.argv[2], int(sys.argv[3])
m = onnx.load(src); g = m.graph
for v in list(g.input)[:1] + list(g.output):
    d = v.type.tensor_type.shape.dim
    d[0].ClearField("dim_param"); d[0].dim_value = 1; d[3].dim_value = T
del g.value_info[:]
onnx.checker.check_model(m); onnx.save(m, dst)
