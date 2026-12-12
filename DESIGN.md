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

<!-- impeccable:design-map -->
Name: MRLC LMS — Blue & Slate
Colors: primary: action-blue #2457bd; secondary: slate-ink #283b55; tertiary: school-gold #f2b84b; neutral: canvas #f4f6fa; status: success #17714d; primary: on-action #ffffff (+27 more in the sidecar)
Fonts: IBM Plex Sans Variable (headline, title, body, label, caption, badge); Padauk (myanmar-body), Khit Haungg Mon (mon-body)
Spacing: xs 4px, sm 8px, md 16px, lg 24px
Radius: sm 0.3rem, md 0.4rem, lg 0.5rem
North Star: "The Shared Staffroom"
Rules:
- The One Blue Rule. Primary actions and links are blue; secondary controls are neutral.
- The Gold Is Not a Button Rule. Gold remains a school-brand accent and warning/category colour, never the default action.
- The Words Not Hue Rule. Status always includes text or an icon, not colour alone.
- The Accent Fill Rule. On light surfaces School Gold and School Coral are fills, borders and markers, never text or icon colour: gold on white is 1.8:1 and coral 2.9:1.
- The Chart Order Rule. Data series take `--chart-1` to `--chart-5` in order: blue, green, purple, amber, red.
- The Layered Dark Rule. Dark mode lifts by surface tone (Canvas `#101722` below Surface `#192332`), never by shadow or pure black.
- The Script Contrast Rule. Burmese and Mon stack vowel signs and medials above and below the line, and thin strokes vanish first.
- The Script Room Rule. Use the fixed Z20 Khit Haungg font for Mon (`mnw`) and Padauk for Burmese (`my`). Set line height to 1.9 for body text and 1.6 for headings, with normal letter spacing.
- The No Lift Rule. Surfaces never float.
Don't:
- Don't use gold or coral as the default action colour.
- Don't add shadows to cards or panels inside the app shell.
- Don't add decorative ledger stripes.
- Don't signal status with colour alone.
- Don't apply tight Latin line heights to Burmese or Mon text.
- Don't restyle game artwork, Learning Quest or student exam paper themes with these tokens.
- Don't borrow marketing typography, imagery or brand marks from the reference products.
Do:
- Do keep primary actions and links blue (`action-blue`) and every secondary control neutral.
- Do separate content with 1px hairline borders on solid backgrounds.
- Do validate body and button text at 4.5:1 or better, and focus rings and input outlines at 3:1 against adjacent surfaces.
- (+3 more)
Map: src/index.css
Full: .impeccable/design-full.md (read a section when you need its detail)
