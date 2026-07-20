import re

file_path = "/home/shashank-s/Documents/shashank/ssvisionlab/web/src/core/api/ApiClient.ts"
with open(file_path, "r") as f:
    content = f.read()

target = "this.baseUrl = options.baseUrl || '';"
replacement = "this.baseUrl = options.baseUrl || import.meta.env.VITE_API_URL || '';"
content = content.replace(target, replacement)

with open(file_path, "w") as f:
    f.write(content)
