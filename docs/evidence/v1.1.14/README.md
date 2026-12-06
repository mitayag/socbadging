# v1.1.14 form-layout evidence

Sanitized before-and-after evidence for Task 11. All screenshots were captured with a disposable
synthetic E2E database and synthetic role templates; no production account, permission, credential
or secret is shown.

## Faculty creation

- `before-faculty-create-desktop.png` / `after-faculty-create-desktop.png`
- `before-faculty-create-wide.png` / `after-faculty-create-wide.png`
- `before-faculty-create-tablet.png` / `after-faculty-create-tablet.png`
- `before-faculty-create-mobile.png` / `after-faculty-create-mobile.png`
- `before-faculty-create-narrow.png` / `after-faculty-create-narrow.png`
- `before-faculty-create-roles-permissions.png` /
  `after-faculty-create-roles-permissions.png`

The before images show the delegation block confined to one column with a large unused area and a
single long permission list. The after images show full-width sections, three role-template columns
at desktop width, grouped permission panels, a dedicated scope section and accessible form actions.

## Faculty delegation and representative modules

- `before-faculty-delegation-desktop.png` / `after-faculty-delegation-desktop.png`
- `before-faculty-delegation-mobile.png` / `after-faculty-delegation-mobile.png`
- `before-roles-permissions.png` / `after-roles-permissions.png`
- `before-students.png` / `after-students.png`
- `before-classes.png` / `after-classes.png`
- `before-catalog.png` / `after-catalog.png`
- `before-backups.png` / `after-backups.png`

## Validation summary

- Unit tests: 147 files, 1023 tests passed.
- Targeted integration: 13 tests passed.
- v1.1.14 Playwright: 4/4 desktop passed.
- v1.1.12 Faculty creation regression: 2/2 passed.
- v1.1.11 dialog regression: 4/4 passed.
- Production build passed.
- Firefox project is not configured in this repository.
