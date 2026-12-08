# Agent Guidelines

## Naming Conventions

- **Avoid abbreviations** in variable, function, parameter, type, and file names. Write full words instead (for example: `directory` instead of `dir`, `temporary` instead of `temp`, `previous` instead of `prev`, `argument` instead of `arg`, `milliseconds` instead of `ms`, `game` instead of `g`).
- **Allowed exceptions:** `id` and `sync` are fine, as are standard acronyms like `HTML`, `HTTP`, `JSON`, `URL`, `IP`, `QR`, and `SVG`.
- **File names:** Use `snake_case` (underscores `_`) for file names in `sdk/`.
- **Descriptive module names:** Avoid generic catch-all files like `utils.ts`; organize helpers under clear domain-specific names (e.g., `sdk/tools/`, `sdk/console/`, `sdk/controller/components/`).
