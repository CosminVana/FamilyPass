# Claude Instructions

The single source of truth for AI instructions is the `.github/` folder (shared with GitHub Copilot). Do not duplicate content here; edit the files in `.github/` instead.

@.github/copilot-instructions.md

## Topic-specific instructions

Each file below declares in its `applyTo` front matter which files it targets. Follow it when working on matching files.

@.github/instructions/api-controllers.instructions.md
@.github/instructions/configuration.instructions.md
@.github/instructions/cqrs-mediator.instructions.md
@.github/instructions/data-access.instructions.md
@.github/instructions/project-structure.instructions.md
@.github/instructions/testing.instructions.md

## Prompts

Reusable prompts are in `.github/prompts/` (for example `update-database-diagram.prompt.md`). Read and follow the file when asked to perform that task.
