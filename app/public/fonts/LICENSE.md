# Fonts

## Map label glyphs

`Inter Regular/`, `Inter Medium/` and `Inter SemiBold/` hold pre-rendered map glyphs
(signed-distance-field PBF ranges, MapLibre format) of **Inter** (D74).

- Font: Inter from `@fontsource/inter@5.3.1`, licensed under the SIL Open Font License 1.1
  (https://openfontlicense.org). © The Inter Project Authors (https://github.com/rsms/inter).
- Built by `pipeline/tools/build_fonts.py` with fontTools (MIT) and `@kartore/glyphore@0.2.0` (MIT OR Apache-2.0).
- Alphabets: Latin (incl. extended and Vietnamese), Greek, Cyrillic. Chinese/Japanese/Korean labels are drawn
  with the device's own fonts (MapLibre `localIdeographFontFamily`).

## Interface fonts (`web/`)

From the Utmark design system (D72), Latin subsets, all under the SIL Open Font License 1.1:

- `Inter-latin.woff2`: Inter, © The Inter Project Authors.
- `UtmarkDisplay-latin.woff2`: Utmark Display, a modified version of Inter (© The Inter Project Authors),
  distributed under the same licence. It does not use Inter's Reserved Font Name.
- `GeistMono-latin.woff2`: Geist Mono, © The Geist Project Authors (https://github.com/vercel/geist-font).
