from __future__ import annotations
from dataclasses import replace
import street_lido as lido
from street_form import Flare, Wheelbase
from street_wheel import Rim

FORM = replace(lido.FORM, base=Wheelbase(front=1.29, rear=-1.32, radius=.302, arch=.392, tyre=.225, face=.884, outer=.350), flares=(Flare(.020, .085), Flare(.022, .095)))
CUTS = replace(lido.CUTS, clad=.052, sill=.092, lip=.062, apron=[(-.40, .05, 0), (-.40, .398, 0), (.560, .398, .030), (.630, .325, .040), (1.20, .318, 0), (1.20, .05, 0)])
FIT = replace(lido.FIT, rails=(.02, -1.47, .490), exhausts=())
RIM = Rim(arms=5, pair=0, splay=0, width=(.052, .046, .066), twist=0, face='Machined', side='Graphite', size=.226)
CABIN_PLAN = lido.CABIN_PLAN
