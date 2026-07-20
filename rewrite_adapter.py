import re

with open('web/src/core/tal/FPGAToolchainAdapter.ts', 'r') as f:
    content = f.read()

# 1. Add fetchBuildLogs helper
helper = """
  private async fetchBuildLogs(projectId: string): Promise<{ logs: any[], artifacts: any[] }> {
    const kernel = EngineeringKernel.getInstance();
    let logsArray: any[] = [];
    let artifacts: any[] = [];
    try {
      const builds = await kernel.api.request<void, any[]>(`/api/v1/project/${projectId}/builds`, 'GET');
      if (builds && builds.length > 0) {
        builds.sort((a: any, b: any) => b.buildNumber - a.buildNumber);
        const latestBuild = builds[0];
        artifacts = await kernel.api.getBuildArtifacts(latestBuild.id);
        
        for (const art of artifacts) {
          if (art.type === 'log') {
            try {
              const blob = await kernel.api.downloadArtifact(art.id);
              const text = await blob.text();
              const lines = text.split('\\n').filter(Boolean).map((line: string) => ({
                timestamp: new Date().toLocaleTimeString(),
                text: line,
                type: line.toLowerCase().includes('error') ? 'error'
                    : line.toLowerCase().includes('warning') ? 'warning' : 'info'
              }));
              logsArray.push(...lines);
            } catch (e) {
              console.warn(`[FPGAToolchain] Failed to download log artifact ${art.id}`, e);
            }
          }
        }
      }
    } catch (e) {
      console.warn('[FPGAToolchain] Failed to fetch build logs:', e);
    }
    return { logs: logsArray, artifacts };
  }
"""

if "fetchBuildLogs(" not in content:
    content = content.replace("// ── compile ──", helper + "\n  // ── compile ──")

# 2. Fix compile
compile_pattern = r"""(const res = await this\.pollJob\(jobId\);\n\s*const success = res\.status === 'Completed';\n\n\s*let behavioralRTL = '';\n\s*let netlist = '';\n\s*let rtlGraph = '';\n\n\s*)if \(success\) \{[\s\S]*?\} catch \(e\) \{\n\s*console\.warn\('\[FPGAToolchain\] Failed to fetch compilation artifacts from builds:', e\);\n\s*\}\n\s*\}\n\n\s*return \{\n\s*success,\n\s*logs:.*?\n\s*errors:.*?\n\s*diagnostics: \[\],\n\s*behavioralRTL,\n\s*netlist,\n\s*rtlGraph\n\s*\};"""
compile_replacement = r"""\1
      const { logs, artifacts } = await this.fetchBuildLogs(projectId);
      if (logs.length > 0) res.logs = logs;

      try {
        const behArt = artifacts.find(a => a.path === 'BehavioralRTL.json');
        if (behArt) {
          const blob = await kernel.api.downloadArtifact(behArt.id);
          behavioralRTL = await blob.text();
        }
        const netArt = artifacts.find(a => a.path === 'netlist.json');
        if (netArt) {
          const blob = await kernel.api.downloadArtifact(netArt.id);
          netlist = await blob.text();
        }
        const graphArt = artifacts.find(a => a.path === 'rtl_graph.json');
        if (graphArt) {
          const blob = await kernel.api.downloadArtifact(graphArt.id);
          rtlGraph = await blob.text();
        }
      } catch (e) {
        console.warn('[FPGAToolchain] Failed to download compile artifacts:', e);
      }

      return {
        success,
        logs: res.logs.length > 0 ? res.logs : [makeLog(success ? 'Compilation succeeded.' : 'Compilation failed.', success ? 'success' : 'error')],
        errors: success ? [] : res.logs.filter((l: any) => l.type === 'error'),
        diagnostics: [],
        behavioralRTL,
        netlist,
        rtlGraph
      };"""
content = re.sub(compile_pattern, compile_replacement, content)


# 3. Fix simulate
sim_pattern = r"""(const res = await this\.pollJob\(jobId\);\n\s*const success = res\.status === 'Completed';\n\n\s*// Extract VCD content and schematic artifacts.*?\n\s*let vcdContent = '';\n\s*let behavioralRTL = '';\n\s*let netlist = '';\n\s*let rtlGraph = '';\n\s*)if \(success\) \{[\s\S]*?\} catch \(e\) \{\n\s*console\.warn\('\[FPGAToolchain\] Failed to fetch simulation VCD or schematic artifacts from builds:', e\);\n\s*\}\n\s*\}\n\n\s*// If builds VCD download failed or empty, fallback to raw response artifacts search\n\s*if \(!vcdContent && res\.artifacts\) \{[\s\S]*?\}\n\s*\}\n\n\s*const signals = vcdContent \? this\.parseVcd\(vcdContent\) : \[\];\n\n\s*return \{\n\s*success,\n\s*logs:.*?\n\s*vcdContent,\n\s*signals,\n\s*behavioralRTL,\n\s*netlist,\n\s*rtlGraph\n\s*\};"""
sim_replacement = r"""\1
      const { logs, artifacts } = await this.fetchBuildLogs(projectId);
      if (logs.length > 0) res.logs = logs;

      try {
        const vcdArtifact = artifacts.find(a => (a.type as string) === 'waveform' || (a.type as string) === 'vcd' || a.path.endsWith('.vcd'));
        if (vcdArtifact) {
          const blob = await kernel.api.downloadArtifact(vcdArtifact.id);
          vcdContent = await blob.text();
        }
        const behArt = artifacts.find(a => a.path === 'BehavioralRTL.json');
        if (behArt) {
          const blob = await kernel.api.downloadArtifact(behArt.id);
          behavioralRTL = await blob.text();
        }
        const netArt = artifacts.find(a => a.path === 'netlist.json');
        if (netArt) {
          const blob = await kernel.api.downloadArtifact(netArt.id);
          netlist = await blob.text();
        }
        const graphArt = artifacts.find(a => a.path === 'rtl_graph.json');
        if (graphArt) {
          const blob = await kernel.api.downloadArtifact(graphArt.id);
          rtlGraph = await blob.text();
        }
      } catch (e) {
        console.warn('[FPGAToolchain] Failed to download simulate artifacts:', e);
      }

      if (!vcdContent && res.artifacts) {
        for (const art of res.artifacts) {
          if (art.type === 'vcd' && art.content) {
            try { vcdContent = atob(art.content); } catch { vcdContent = art.content; }
            break;
          }
        }
      }

      const signals = vcdContent ? this.parseVcd(vcdContent) : [];

      return {
        success,
        logs: res.logs.length > 0 ? res.logs : [makeLog(success ? 'Simulation completed.' : 'Simulation failed.', success ? 'success' : 'error')],
        vcdContent,
        signals,
        behavioralRTL,
        netlist,
        rtlGraph
      };"""
content = re.sub(sim_pattern, sim_replacement, content)

# 4. Fix synthesize
syn_pattern = r"""(const res = await this\.pollJob\(jobId\);\n\s*const success = res\.status === 'Completed';\n\n\s*let behavioralRTL = '';\n\s*let netlist = '';\n\s*let rtlGraph = '';\n\n\s*)if \(success\) \{[\s\S]*?\} catch \(e\) \{\n\s*console\.warn\('\[FPGAToolchain\] Failed to fetch synthesis artifacts from builds:', e\);\n\s*\}\n\s*\}\n\n\s*return \{\n\s*success,\n\s*logs:.*?\n\s*metrics: \{[\s\S]*?\},\n\s*behavioralRTL,\n\s*netlist,\n\s*rtlGraph\n\s*\};"""
syn_replacement = r"""\1
      const { logs, artifacts } = await this.fetchBuildLogs(projectId);
      if (logs.length > 0) res.logs = logs;

      try {
        const behArt = artifacts.find(a => a.path === 'BehavioralRTL.json');
        if (behArt) {
          const blob = await kernel.api.downloadArtifact(behArt.id);
          behavioralRTL = await blob.text();
        }
        const netArt = artifacts.find(a => a.path === 'netlist.json');
        if (netArt) {
          const blob = await kernel.api.downloadArtifact(netArt.id);
          netlist = await blob.text();
        }
        const graphArt = artifacts.find(a => a.path === 'rtl_graph.json');
        if (graphArt) {
          const blob = await kernel.api.downloadArtifact(graphArt.id);
          rtlGraph = await blob.text();
        }
      } catch (e) {
        console.warn('[FPGAToolchain] Failed to download synthesis artifacts:', e);
      }

      return {
        success,
        logs: res.logs.length > 0 ? res.logs : [makeLog(success ? 'Synthesis completed.' : 'Synthesis failed.', success ? 'success' : 'error')],
        metrics: {
          lutsUsed: 0, lutsTotal: 20800,
          ffsUsed: 0, ffsTotal: 41600,
          bramsUsed: 0, bramsTotal: 50,
          dspsUsed: 0, dspsTotal: 90,
          ioUsed: 0, ioTotal: 106
        },
        behavioralRTL,
        netlist,
        rtlGraph
      };"""
content = re.sub(syn_pattern, syn_replacement, content)


# 5. Fix placeAndRoute
pnr_pattern = r"""(const res = await this\.pollJob\(jobId\);\n\s*const success = res\.status === 'Completed';\n\n\s*)return \{\n\s*success,\n\s*logs:.*?\n\s*metrics: \{[\s\S]*?\}\n\s*\};"""
pnr_replacement = r"""\1
      const { logs, artifacts } = await this.fetchBuildLogs(projectId);
      if (logs.length > 0) res.logs = logs;

      return {
        success,
        logs: res.logs.length > 0 ? res.logs : [makeLog(success ? 'Place & Route completed.' : 'Place & Route failed.', success ? 'success' : 'error')],
        metrics: {
          lutsUsed: 0, lutsTotal: 20800,
          ffsUsed: 0, ffsTotal: 41600,
          bramsUsed: 0, bramsTotal: 50,
          dspsUsed: 0, dspsTotal: 90,
          ioUsed: 0, ioTotal: 106
        }
      };"""
content = re.sub(pnr_pattern, pnr_replacement, content)


# 6. Fix program
prog_pattern = r"""  // ── program ──────────────────────────────────────────────────────────────\n  public async program\(project: FPGAProject, progressCallback: \(progress: number\) => void\): Promise<ProgrammingResult> \{[\s\S]*?\} catch \(err: any\) \{\n\s*return \{\n\s*success: false,\n\s*logs: \[makeLog\(`Programming Error: \$\{err.message\}`.*?\]\n\s*\};\n\s*\}\n\s*\}"""
prog_replacement = r"""  // ── program ──────────────────────────────────────────────────────────────
  public async program(project: FPGAProject, progressCallback: (progress: number) => void): Promise<ProgrammingResult> {
    const kernel = EngineeringKernel.getInstance();
    try {
      progressCallback(10);
      const projectId = await this.ensureProject(project);
      
      const raw = await kernel.api.request<any, any>('/api/v1/program', 'POST', {
        projectId
      });
      const jobId: string = raw.id ?? raw.jobId;
      if (!jobId) throw new Error('Backend did not return a job ID for program');

      progressCallback(30);
      const res = await this.pollJob(jobId);
      progressCallback(90);
      const success = res.status === 'Completed';
      
      const { logs } = await this.fetchBuildLogs(projectId);
      if (logs.length > 0) res.logs = logs;
      
      progressCallback(100);

      return {
        success,
        logs: res.logs.length > 0 ? res.logs : [makeLog(success ? 'Programming completed.' : 'Programming failed.', success ? 'success' : 'error')]
      };
    } catch (err: any) {
      progressCallback(100);
      return {
        success: false,
        logs: [makeLog(`Programming Error: ${err.message}`, 'error')]
      };
    }
  }"""
content = re.sub(prog_pattern, prog_replacement, content)


with open('web/src/core/tal/FPGAToolchainAdapter.ts', 'w') as f:
    f.write(content)

