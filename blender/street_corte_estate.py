from __future__ import annotations
from dataclasses import replace
import street_corte as corte
from street_cabin import Cabin
from street_form import Spoiler
from street_kernel import Spline
from street_skin import Day
from street_wheel import Rim

ROOF = [(-2.60, 1.255), (-2.20, 1.322), (-1.75, 1.378), (-1.25, 1.418), (-.75, 1.438), (-.35, 1.440), (0, 1.422), (.24, 1.374), (.50, 1.268), (.78, 1.112), (1.06, .950), (1.30, .790), (1.55, .600)]
CABIN = [(-2.50, .672), (-2.10, .730), (-1.60, .784), (-1.10, .808), (-.70, .816), (-.10, .820), (.45, .804), (.88, .768), (1.28, .690)]
TAIL = [(.10, -2.280), (.20, -2.326), (.34, -2.362), (.48, -2.370), (.560, -2.362), (.615, -2.338), (.70, -2.326), (.80, -2.324), (.90, -2.308), (.98, -2.268), (1.08, -2.192), (1.18, -2.098), (1.28, -1.994), (1.38, -1.886), (1.55, -1.700)]

FORM = replace(
    corte.FORM, roof=Spline(ROOF), rear_sweep=0, cabin=Spline(CABIN), tail=Spline(TAIL), spoiler=Spoiler(end=-2.055, sweep=.16, half=.520),
    corner_rear=Spline([(.1, .14), (.55, .15), (.80, .12), (.98, .12), (1.20, .10), (1.45, .08)]), blend=Spline([(-2.4, .030), (-1.2, .018), (.5, .014), (1.1, .020)]),
    roof_edge=Spline([(-2.4, .050), (-1.4, .060), (-.4, .066), (.4, .060), (1.2, .045)]),
)
CUTS = replace(
    corte.CUTS, day=Day(rail=.070, foot=.020, back=(-1.905, .80), corner=.045, posts=((-.200, .10, .034), (-1.150, .16, .026))),
    rear_screen=[(-.40, .992, 0), (.552, .992, .055), (.515, 1.268, .050), (.37, 1.280, .20), (-.40, 1.286, 0)], rear_view='face', rear_from=-1.80,
    doors=(corte.CUTS.doors[0], [(-.06, .256, 0), (-.06, 1.60, 0), (-1.048, 1.60, 0), (-1.150, .965, .02), (-1.182, .840, .14), (-1.120, .68, .20), (-1.020, .52, .25), (-.965, .36, .14), (-.905, .256, .05)]),
    gate=[(-.40, .55, 0), (.575, .55, 0), (.590, .640, .10), (.655, .80, .30), (.655, 1.00, .20), (.585, 1.33, .10), (.585, 1.70, 0), (-.40, 1.70, 0)], gate_view='face', gate_top=-1.760,
)
FIT = replace(corte.FIT, rear_wiper=True, fin=-1.560, rails=(.04, -1.760, .515), stop=(1.258, .13, .012))
RIM = Rim(arms=10, pair=0, splay=0, width=(.026, .020, .026), twist=0, face='Machined', side='Graphite', size=.228)
CABIN_PLAN = Cabin(seat=.05, bench=-.86, dash=.60, shelf=(-1.06, -2.12, .962))
