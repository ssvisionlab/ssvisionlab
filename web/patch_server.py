import re

file_path = "/home/shashank-s/Documents/shashank/ssvisionlab/web/server.ts"
with open(file_path, "r") as f:
    content = f.read()

target = """};



// ── WebSocket Broadcaster"""
replacement = """};

// Seed default project to survive server restarts
mockProjects.set('ssvisionlab_default', {
  id: 'ssvisionlab_default',
  name: 'Default Project',
  files: { ...defaultProjectFiles }
});

// ── WebSocket Broadcaster"""
content = content.replace(target, replacement)

with open(file_path, "w") as f:
    f.write(content)
