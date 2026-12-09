# Подъём из пещеры

| Мемы | Этап | Визуальная идея |
| --- | --- | --- |
| 1–33 | Глубины | Существующий фиолетовый фон, сталактиты, отблески лавы. |
| 34–66 | Живой грот | Бирюзовые кристаллы, подземная вода, влажный мох. Свет исходит из самой пещеры, небо ещё не видно. |
| 67–99 | Устье пещеры | Корни и папоротники, солнечные лучи, проём с небом прямо над героем. Нижняя часть остаётся в тени. |
| 100 | Выход | Идея финала: последний ответ резко поднимает котика через верхний проём; камера следует вверх, затем открывается поверхность. |

## Готовые изображения

- `stage-2-living-grotto.png` — второй этап.
- `stage-3-sunlit-exit.png` — третий этап.

Оба фона — отдельные горизонтальные изображения. Середина оставлена свободной для башни и котика. Интерфейс, башня, персонаж и поверхность лавы не нарисованы внутри фонов. Изображения созданы встроенным инструментом imagegen по референсу `cave-natural-desktop.webp`; для третьего этапа второй фон также использован как референс стиля. Фоны пока сохранены как ассеты; автоматическая смена этапов и финальный вылет требуют отдельной реализации игровой прогрессии.

## Промпты генерации

### Второй этап

Use case: stylized-concept. Create ONE finished game background for stage 2 of a vertical ascent game. Input image is STYLE AND COMPOSITION REFERENCE ONLY: match its lovely hand-painted 2D cartoon adventure environment, clean irregular rock outlines, shaded faceted ledges, layered depth, no photorealism. Landscape 16:9 full bleed. This is the next level ABOVE that deep purple lava cave: a living underground turquoise crystal grotto, still clearly deep inside a cave, no sky or exit visible yet. Dark desaturated violet slate rocks, luminous aquamarine crystal clusters on the side ledges, damp teal moss, a few small glowing mushrooms, thin waterfalls running down the RIGHT side terraces into unseen depths. Rock ledges and dark natural side tunnel openings at left and right, organic varied shapes, some stalactites overhead. Gently glowing turquoise veins and reflected water light, atmospheric blue-green distance, subtle warm amber bounce from the bottom as lava remains far below. Keep the MIDDLE 35 percent of image quiet, open deep vertical cavern space for overlaying a character and tower; frame detail on the outer left and right, no central platforms, no central waterfall. Make this a cohesive evolution of the reference rather than a different art style. Usable game environment asset only: absolutely no text, titles, panels, letters, UI, characters, animals, tower, lava surface, watermark, borders or collage. Output one landscape background.

### Третий этап

Use case: stylized-concept. Create ONE finished game background for STAGE THREE, the final underground level before escaping on the hundredth answer. Input images 1 and 2 are STYLE REFERENCES of the first and second stages. Match their clean hand-painted 2D cartoon adventure art, organically faceted ledges with dark outlines, layered atmospheric cavern depth. Full bleed landscape 16:9. Scene: uppermost part of the same vertical cave shaft, the mouth of the cave near the surface. IMPORTANT composition: a real irregular opening to pale blue sky and sunlit foliage at TOP CENTER, spanning about central 35% width and top 20% height, opening upward like a vertical shaft, NOT a doorway at ground level. Warm morning sunlight descends in broad gentle diagonal rays. Rocky violet slate and muted warm grey cliff walls frame BOTH SIDES, organic ledges with lush green moss and small ferns, long tree roots and trailing ivy reaching down from the ceiling edges; occasional tiny residual turquoise crystals lower down visually connect to previous stage. Lower half still inside a deep purple-blue cave with atmospheric shadow, upper ledges lit soft golden green; feel hopeful and near freedom yet still distinctly underground. Central 35 percent remains open quiet vertical shaft for overlaying a character and tower, no central platforms or bridge. Side ledges stagger upward naturally, few small side recesses, subtly different silhouette/layout from reference, thin waterfall ONLY on far right side if included. The very top sky opening must be the clear goal. Don't show full outside landscape yet. No lava glow in this upper level. No text, titles, labels, UI, panels, characters, animals, buildings, tower, letters, watermark, borders or collage. A usable background in the SAME illustration style as both references, not photorealistic.
