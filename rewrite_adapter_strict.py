import re

with open('web/src/core/tal/FPGAToolchainAdapter.ts', 'r') as f:
    content = f.read()

# Replace all fallbacks like:
# logs: res.logs.length > 0 ? res.logs : [makeLog(success ? '...' : '...', success ? 'success' : 'error')],
# with:
# logs: res.logs,

content = re.sub(
    r"logs: res\.logs\.length > 0 \? res\.logs : \[makeLog\(.*?\)\],",
    r"logs: res.logs || [],",
    content
)

with open('web/src/core/tal/FPGAToolchainAdapter.ts', 'w') as f:
    f.write(content)

