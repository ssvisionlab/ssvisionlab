import re

file_path = "/home/shashank-s/Documents/shashank/ssvisionlab/web/src/ui/panels/FPGAPlatform/DigitalTwinStudio.tsx"
with open(file_path, "r") as f:
    content = f.read()

# 1. Add the SimulationTimeDisplay component right before DigitalTwinStudio definition
target1 = "export const DigitalTwinStudio: React.FC = () => {"
replacement1 = """const SimulationTimeDisplay = () => {
  const time = useSimulationStore(state => state.time);
  return <span className="text-indigo-300 font-bold font-mono">t = {time} ns</span>;
};

export const DigitalTwinStudio: React.FC = () => {"""
content = content.replace(target1, replacement1)

# 2. Replace {time} with <SimulationTimeDisplay />
target2 = '<span className="text-indigo-300 font-bold font-mono">t = {time} ns</span>'
replacement2 = '<SimulationTimeDisplay />'
content = content.replace(target2, replacement2)

with open(file_path, "w") as f:
    f.write(content)
