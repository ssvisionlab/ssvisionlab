import re

file_path = "/home/shashank-s/Documents/shashank/ssvisionlab/web/src/core/kernel/EngineeringSocket.ts"
with open(file_path, "r") as f:
    content = f.read()

target = """      let defaultUrl = 'wss://ssvisionlab.onrender.com/ws';
      if (typeof window !== 'undefined' && window.location) {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        defaultUrl = `${protocol}//${window.location.host}/ws`;
      }
      this.url = defaultUrl;"""

replacement = """      let defaultUrl = 'wss://ssvisionlab.onrender.com/ws';
      if (import.meta.env.VITE_WS_URL) {
        defaultUrl = import.meta.env.VITE_WS_URL;
      } else if (typeof window !== 'undefined' && window.location) {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        defaultUrl = `${protocol}//${window.location.host}/ws`;
      }
      this.url = defaultUrl;"""

content = content.replace(target, replacement)

with open(file_path, "w") as f:
    f.write(content)
