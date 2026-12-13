# Cómo construir B, F, H e I en paralelo

## Opción A: Claude Code en la nube (sigue aunque apagues el PC)
1. En claude.ai/code, conecta este repositorio de GitHub.
2. Abre **4 sesiones**, una por módulo. En cada una pega `docs/prompts/_comun.md` + el prompt del módulo, y pide que trabaje en la rama indicada y abra un PR hacia `main`.
3. Revisa los 4 PR. Como cada módulo toca solo su archivo, no deberían chocar. Fusiónalos.
4. Publica en el artifact: en un chat de claude.ai con las herramientas de artifacts, pide "publica index.html, engine.js y modulos/*.js de main en el artifact UApJ83sZ7X1n31D6GmRt8B".

## Opción B: Claude Code local con worktrees (el PC tiene que seguir encendido)
```bash
git worktree add ../torre-b -b modulo-b
git worktree add ../torre-f -b modulo-f
git worktree add ../torre-h -b modulo-h
git worktree add ../torre-i -b modulo-i
# una terminal por carpeta:
cd ../torre-b && npm install && claude
```
Al terminar: `git worktree remove ../torre-b` (lo mismo para cada carpeta), fusiona las ramas y publica igual que en el paso 4 de la opción A.

## Orden si el tiempo no alcanza
H y F primero (son las más demostrables), luego B. I va al final, porque con datos simulados tiene poco que mostrar.
