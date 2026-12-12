---
name: MRLC LMS — Blue & Slate
description: One calm, shared workspace for running the Mon Refugee Learning Centre GED School.
colors:
  action-blue: "#2457bd"
  on-action: "#ffffff"
  canvas: "#f4f6fa"
  surface: "#ffffff"
  ink: "#172438"
  ink-muted: "#526176"
  slate-ink: "#283b55"
  slate-tint: "#e8edf4"
  selection: "#e7efff"
  border: "#cbd3df"
  input-outline: "#8291a6"
  navigation: "#162b49"
  navigation-ink: "#f1f5fc"
  navigation-active: "#244675"
  success: "#17714d"
  warning: "#945200"
  destructive: "#b42335"
  school-gold: "#f2b84b"
  school-coral: "#e97961"
  action-blue-dark: "#a7c5ff"
  on-action-dark: "#102341"
  canvas-dark: "#101722"
  surface-dark: "#192332"
  ink-dark: "#edf2fa"
  ink-muted-dark: "#afbdd0"
  slate-tint-dark: "#253348"
  selection-dark: "#223c60"
  border-dark: "#46566d"
  input-outline-dark: "#71829b"
  navigation-dark: "#0d1420"
  success-dark: "#8cdbb0"
  warning-dark: "#f2c16b"
  destructive-dark: "#ffa4ad"
typography:
  headline:
    fontFamily: "IBM Plex Sans Variable, Geist Variable, system-ui, -apple-system, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: "2rem"
    letterSpacing: "-0.025em"
  title:
    fontFamily: "IBM Plex Sans Variable, Geist Variable, system-ui, -apple-system, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: "1.75rem"
  body:
    fontFamily: "IBM Plex Sans Variable, Geist Variable, system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
    fontFeature: "\"cv02\", \"cv03\", \"cv04\", \"cv11\", \"tnum\""
  label:
    fontFamily: "IBM Plex Sans Variable, Geist Variable, system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: "1.25rem"
  caption:
    fontFamily: "IBM Plex Sans Variable, Geist Variable, system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: "1rem"
  badge:
    fontFamily: "IBM Plex Sans Variable, Geist Variable, system-ui, -apple-system, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    letterSpacing: "0.07em"
  myanmar-body:
    fontFamily: "Padauk, Noto Sans Myanmar, Myanmar Text, Myanmar Sangam MN, system-ui, sans-serif"
    lineHeight: 1.9
  mon-body:
    fontFamily: "Khit Haungg Mon, IBM Plex Sans Variable, Padauk, Noto Sans Myanmar, Myanmar Text, Myanmar Sangam MN, system-ui, sans-serif"
    lineHeight: 1.9
rounded:
  sm: "0.3rem"
  md: "0.4rem"
  lg: "0.5rem"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.action-blue}"
    textColor: "{colors.on-action}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    height: "40px"
    padding: "0 14px"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    height: "40px"
    padding: "0 14px"
  button-secondary:
    backgroundColor: "{colors.slate-tint}"
    textColor: "{colors.slate-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    height: "40px"
    padding: "0 14px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "40px"
    padding: "4px 12px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "16px"
  badge:
    backgroundColor: "{colors.action-blue}"
    textColor: "{colors.on-action}"
    typography: "{typography.badge}"
    rounded: "{rounded.sm}"
    height: "20px"
    padding: "2px 8px"
  nav-item:
    backgroundColor: "{colors.navigation}"
    textColor: "{colors.navigation-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px"
  nav-item-active:
    backgroundColor: "{colors.navigation-active}"
    textColor: "{colors.navigation-ink}"
    rounded: "{rounded.md}"
---

# Design System: MRLC LMS — Blue & Slate

## Overview

**Creative North Star: "The Shared Staffroom"**

Approved direction: Blue & Slate, 5 November 2026. School operations read as one shared workspace: clear actions, quiet content surfaces, and nothing competing with the work. Teachers, office staff, students and families all pass through the same room, so the interface stays calm and predictable and lets the records, timetables, exams and messages carry the attention. Preserve the school logo, the multilingual typography and the existing workflows.

The system is built for heavy daily data entry. Controls are crisp and efficient: flat, bordered, softly cornered, sized for quick repeat use, with blue reserved for the one action that moves the task forward. Light mode works on cool white surfaces over a pale slate canvas; dark mode uses layered blue-grey surfaces rather than black.

References: Google for Education (Refero style bf4966c6-7f2f-47a2-ac10-8a496c044d5e) informs white content surfaces, blue interactive emphasis and green success. Linear changelog (11d3e58a-87d7-4a9a-bbf5-720f4fd3ffc6) informs layered dark surfaces only. Mobbin Circle and Teachable course dashboards informed restrained shell colour and clear content boundaries. Do not borrow marketing typography, imagery or brand marks from any of them.

Scope: this file governs the school LMS. Learning Quest keeps its own scoped system (`.lq-*` in `src/index.css`), games keep their authored artwork, and student exam paper themes stay separate and selectable.

**Key Characteristics:**
- Blue for actions and links only; everything else is neutral slate.
- Flat surfaces separated by tone and hairline borders, never by shadow.
- 40px controls with small, consistent corners for fast, repeatable entry.
- Tabular numerals throughout, because so much of the school runs on numbers.
- Burmese and Mon render at their real line heights.

## Colors

A cool, low-chroma slate palette with one decisive action blue; school brand colours appear as accents, never as the default action. `src/index.css` owns the authoritative light and dark tokens; the `-dark` entries above are the dark-mode values of the same roles.

### Primary
- **Action Blue** (`action-blue`): primary buttons, links, focus rings, active controls and the first chart series. In dark mode it lightens to `action-blue-dark` with `on-action-dark` text.
- **Action Text** (`on-action`): text and icons on Action Blue.

### Secondary
- **Sidebar** (`navigation`): the application sidebar. Its items use **Sidebar Text** (`navigation-ink`), and the current page sits on **Sidebar Active** (`navigation-active`).
- **Slate Text** (`slate-ink`) on **Slate Fill** (`slate-tint`): secondary buttons and muted fills.

### Tertiary
- **School Gold** (`school-gold`) and **School Coral** (`school-coral`): school-brand accents, category markers and priority cues. Never the default action colour.

### Neutral
- **Canvas** (`canvas`): page background behind all content.
- **Surface** (`surface`): cards, panels, popovers and inputs.
- **Text** (`ink`): main text. **Muted Text** (`ink-muted`): supporting text.
- **Selection** (`selection`): selected rows, accent fills and hover states on Action Blue text.
- **Border** (`border`): content boundaries. **Input Border** (`input-outline`): input strokes, kept darker than borders so fields are findable.

### Status
- **Success Green** (`success`), **Warning Amber** (`warning`) and **Danger Red** (`destructive`), each with a lighter dark-mode value.

### Named Rules
**The One Blue Rule.** Primary actions and links are blue; secondary controls are neutral. If two blue buttons sit side by side, one of them is wrong.

**The Gold Is Not a Button Rule.** Gold remains a school-brand accent and warning/category colour, never the default action.

**The Words Not Hue Rule.** Status always includes text or an icon, not colour alone. Charts keep differentiated categories.

**The Accent Fill Rule.** On light surfaces School Gold and School Coral are fills, borders and markers, never text or icon colour: gold on white is 1.8:1 and coral 2.9:1. Put Text (`ink`) on a gold or coral fill (8.7:1 and 5.5:1). Where coral must be text, use the darker workspace value (`#a13d2b` light, `#ffac98` dark). In dark mode both accents read as text on Surface (8.8:1 and 5.6:1). One accent per card; an accent never carries the meaning on its own.

**The Chart Order Rule.** Data series take `--chart-1` to `--chart-5` in order: blue, green, purple, amber, red. Each holds at least 5:1 on Surface in both modes. Five series is the limit; group the rest as "Other". Series 2 and 5 share the success and danger values, so reserve them for good and bad outcomes when a chart has them, and keep gold and coral out of data series. Label lines directly or with a legend.

**The Layered Dark Rule.** Dark mode lifts by surface tone (Canvas `#101722` below Surface `#192332`), never by shadow or pure black. Every role switches to its `-dark` value; never reuse a light value on a dark surface. Border (dark) is 2.1:1, so it separates content but must not be the only outline of a control; inputs use Input Border (dark) at 4.0:1.

**The Script Contrast Rule.** Burmese and Mon stack vowel signs and medials above and below the line, and thin strokes vanish first. Running text in these scripts uses Text (`ink`), not Muted Text, below 14px, and is never set below 12px. Never apply uppercase tracking (the badge style) to these scripts: they have no case, and spacing breaks the stacks.

## Typography

**Body Font:** IBM Plex Sans Variable (with Geist Variable, then system-ui)
**Mon** uses Khit Haungg Mon (fixed Z20) for Myanmar script and IBM Plex Sans Variable for Latin text.
**Burmese** uses Padauk (with Noto Sans Myanmar, Myanmar Text, Myanmar Sangam MN)
**News headlines** retain the original Khit Haungg display face.

**Character:** A single, sturdy humanist sans for every role, set compact for scanning. Stylistic alternates (`cv02`, `cv03`, `cv04`, `cv11`) and tabular numerals are on for the whole body, so columns of marks, fees and dates align.

### Hierarchy
- **Headline** (700, 1.5rem, 2rem line, -0.025em): page titles.
- **Title** (600–700, 1.125rem, 1.75rem line): section and card headings.
- **Body** (400, 0.875rem, 1.25rem line): the working size for tables, forms and most text.
- **Label** (600, 0.875rem): buttons and field labels.
- **Caption** (400, 0.75rem, 1rem line): metadata, timestamps and helper text. Never smaller than 11px.
- **Badge** (600, 11px, uppercase, 0.07em tracking): status chips only.

### Named Rules
**The Script Room Rule.** Use the fixed Z20 Khit Haungg font for Mon (`mnw`) and Padauk for Burmese (`my`). Set line height to 1.9 for body text and 1.6 for headings, with normal letter spacing. Leave room for stacked vowels and medials.

## Layout

A fixed Sidebar sidebar holds navigation; content sits on the Canvas in white panels. Spacing follows a 4px base (4, 8, 16, 24px). Cards use 16px padding (12px in their small size) with 16px gaps. Default controls are 40px tall, small ones 32px and large ones 44px; use the large size where touch is likely. Layouts adapt down to phone widths without horizontal page scrolling.

## Elevation & Depth

The system is flat. Inside the app shell, cards and the `shadow-*` utilities render with no shadow; depth comes from tone (canvas, surface, selection) and hairline borders. Dark mode layers blue-grey surfaces (canvas, then surface, then slate tint) in place of shadows.

### Named Rules
**The No Lift Rule.** Surfaces never float. If something needs to stand out, change its tone or border, not its shadow.

## Shapes

Small, consistent corners. Buttons, inputs, cards and badges use the small radius (0.3rem); sidebar items use 0.4rem; the base radius is 0.5rem, and larger `rounded-xl`/`2xl`/`3xl` utilities are normalised back to it inside the app shell. Timetable forms are fully square (0). Borders are 1px; remove decorative ledger stripes.

## Components

Crisp and efficient: everything is built for quick, repeated use during a school day.

### Buttons
- **Shape:** small corners (0.3rem), 1px border, 40px tall by default.
- **Primary:** Action Blue fill with white 600-weight text; hover softens the fill to 90% opacity.
- **Outline:** Surface with a soft ink border; on hover it inverts to an ink fill with canvas-coloured text.
- **Secondary:** Slate Fill fill with Slate Text text.
- **Ghost / Link:** no fill; ghost gains a muted fill on hover, link underlines in blue.
- **Destructive:** a light red wash with Danger Red text, never a solid red block.
- **Focus:** a visible ring in the focus colour on every variant.
- **Exam Studio:** blue actions with white text in both light and dark mode.

### Badges
- **Style:** 20px tall, uppercase 11px labels with 0.07em tracking, small corners.
- **Variants:** primary (blue), secondary (slate), outline (hairline), destructive (red wash).

### Cards / Containers
- **Corner Style:** small (0.3rem).
- **Background:** Surface on the canvas (surface-dark in dark mode).
- **Shadow Strategy:** none (see Elevation & Depth).
- **Border:** 1px hairline.
- **Internal Padding:** 16px, or 12px in the small size.

### Inputs / Fields
- **Style:** Surface fill, Input Border stroke, small corners, 40px tall, 12px side padding.
- **Focus:** stroke shifts to the focus colour with a soft 2px ring.
- **Error / Disabled:** errors take a red stroke; disabled fields dim and stop accepting input.

### Navigation
- **Style:** Sidebar sidebar, light text, 14px items with 8px padding and 0.4rem corners.
- **States:** hover and the current page use the lighter navy (`navigation-active`); keyboard focus shows a light-blue ring.
- **Mobile:** the sidebar collapses to icons or a sheet.

## Do's and Don'ts

### Do:
- **Do** keep primary actions and links blue (`action-blue`) and every secondary control neutral.
- **Do** separate content with 1px hairline borders on solid backgrounds.
- **Do** validate body and button text at 4.5:1 or better, and focus rings and input outlines at 3:1 against adjacent surfaces.
- **Do** preserve keyboard focus, touch targets, reduced-motion behaviour and clear loading and error states.
- **Do** use the semantic tokens from `src/index.css` for shared controls so both themes stay correct.
- **Do** keep printed documents and signatures in their ink colours.

### Don't:
- **Don't** use gold or coral as the default action colour.
- **Don't** add shadows to cards or panels inside the app shell.
- **Don't** add decorative ledger stripes.
- **Don't** signal status with colour alone.
- **Don't** apply tight Latin line heights to Burmese or Mon text.
- **Don't** restyle game artwork, Learning Quest or student exam paper themes with these tokens.
- **Don't** borrow marketing typography, imagery or brand marks from the reference products.
