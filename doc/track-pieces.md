# Track pieces

The Scalextric Sport pieces the Track page builds layouts from, and their geometry. The catalog is in
`web/src/libs/layout/catalog.ts`; each piece's id is its catalog reference.

Sources:

- The references and the names: the product pages of uk.scalextric.com (for instance
  [C8206](https://uk.scalextric.com/products/radius-2-curve-45a-x-2-c8206),
  [C8234](https://uk.scalextric.com/products/radius-2-curve-225a-x-2-c8234),
  [C8204](https://uk.scalextric.com/products/radius-3-curve-225a-x-2-c8204),
  [C8435](https://uk.scalextric.com/products/scalextric-digital-arc-pro-c8435)).
- The dimensions: the lengths in the product names, and the figures that circulate among slot-car retailers and
  forums.

None is **measured** yet: every dimension below is **to verify** on real pieces. A few millimetres wrong, and a loop
that closes on the floor does not close in the editor (it allows 1 mm), so this table is the first thing to check when
it happens.

## Geometry

- Track width: **156 mm**, two lanes **78 mm** apart (39 mm each side of the centre line). **to verify**
- A curve's radius is that of the track's centre line. Each radius is one track width larger than the one inside it,
  so that curves nest: R1 **214 mm**, R2 **370 mm**, R3 **526 mm**, R4 **682 mm**. **to verify**
- Directions are multiples of 22.5°: every curve turns by 22.5° or 45°.

## Pieces

| Reference | Piece | Geometry |
| --- | --- | --- |
| C8435 | ARC Pro powerbase | straight, 350 mm (Scalextric's page: "350mm ARC PRO Powerbase") |
| C8205 | Standard straight | 350 mm |
| C8207 | Half straight | 175 mm |
| C8200 | Quarter straight | 87.5 mm: sold as "87 mm", four make a standard straight **to verify** |
| C8236 | Short straight | 78 mm |
| C8278 | R1 curve 22.5° | radius 214 mm |
| C8202 | R1 curve 45° | radius 214 mm |
| C8234 | R2 curve 22.5° | radius 370 mm |
| C8206 | R2 curve 45° | radius 370 mm |
| C8204 | R3 curve 22.5° | radius 526 mm |
| C8235 | R4 curve 22.5° | radius 682 mm |

Not in the catalog yet: the lane changers, the chicane, the crossover, the hairpins, and bridges (the layouts stay
flat).

## How the editor checks a layout

- **Joined**: two ends join when they are less than 1 mm apart and face each other.
- **Closed**: every end is joined, and the joins go round all the pieces once.
- **Overlap**: each piece covers its outline, 1 mm smaller on each side and at each end, so that pieces that only
  touch (end to end, side by side, or nested curves) do not overlap.
- **One powerbase.**

## How the generator closes a loop

A point of a layout is a sum of whole half-millimetres along 8 directions (the 16 directions are opposite in pairs,
and the 8 others are independent over the rationals; every length above is a whole number of half-millimetres). The
generator keeps these sums, and a loop closes when they all come back to 0: two points a millimetre apart can be far
apart in these sums, and no pieces lead from one to the other. With few kinds of pieces, the search finds such loops;
with many, it falls back to half a loop, completed by the same pieces after straights as long as the powerbase: a
standard straight, or two half straights, or shorter ones (the layout is then the same when turned by half a turn).
