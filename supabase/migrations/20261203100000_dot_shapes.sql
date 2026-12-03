-- Seven more shapes a dot can have, beside the square and the flower (features/dots/lib/looks.ts).

alter table public.dots drop constraint dots_shape_check;

alter table public.dots add constraint dots_shape_check check (
  shape in ('squircle', 'circle', 'pill', 'egg', 'triangle', 'pentagon', 'arch', 'dome', 'flower')
);
