import ast, sys
plain = (0, 1, 2, 3, .5, -1)
for path in sys.argv[1:]:
    tree = ast.parse(open(path).read()); found = []
    for fn in ast.walk(tree):
        if isinstance(fn, ast.FunctionDef):
            for n in ast.walk(fn):
                if isinstance(n, ast.Constant) and isinstance(n.value, (int, float)) and not isinstance(n.value, bool) and n.value not in plain: found.append((n.lineno, n.value))
    found = sorted(set(found)); print(f'{len(found):4d} {path}', ' '.join(f'{a}:{b}' for a, b in found[:14]))
