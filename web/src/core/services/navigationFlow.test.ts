import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPathForRoute,
  getLeavePromptCopy,
  getLeavePromptReason,
  getTargetDisplayLabel,
  isProjectOverviewRoute,
  parseRouteFromPath,
  shouldPromptOnLeave,
} from './navigationFlow';

describe('navigationFlow', () => {
  it('parses canonical routes and safely normalizes unknown paths to entry hub', () => {
    assert.deepEqual(parseRouteFromPath('/'), { view: 'entry' });
    assert.deepEqual(parseRouteFromPath('/hub/'), { view: 'entry' });
    assert.deepEqual(parseRouteFromPath('/academy'), { view: 'home' });
    assert.deepEqual(parseRouteFromPath('/lab'), { view: 'lab' });
    assert.deepEqual(parseRouteFromPath('/privacy.html'), { view: 'privacy' });
    assert.deepEqual(parseRouteFromPath('/terms.html'), { view: 'terms' });
    assert.deepEqual(parseRouteFromPath('/about'), { view: 'about' });
    assert.deepEqual(parseRouteFromPath('/contact'), { view: 'contact' });
    assert.deepEqual(parseRouteFromPath('/validation'), { view: 'entry' });
    assert.deepEqual(parseRouteFromPath('/workspace/blinky_uno'), {
      view: 'playground',
      projectId: 'blinky_uno',
    });
    assert.deepEqual(parseRouteFromPath('/project/blinky_f103'), {
      view: 'project_overview',
      projectId: 'blinky_f103',
    });
    assert.deepEqual(parseRouteFromPath('/guide/guide_linker'), {
      view: 'guide',
      guideId: 'guide_linker',
    });
    assert.deepEqual(parseRouteFromPath('/workspace'), { view: 'entry' });
    assert.deepEqual(parseRouteFromPath('/nonexistent/deep/path'), { view: 'entry' });
    assert.deepEqual(parseRouteFromPath('/workspace/bad path!'), { view: 'entry' });
  });

  it('dispatches Academy course-track links to their public project overview', () => {
    for (const projectId of ['blinky_uno', 'gate_basys3', 'blinky_f103']) {
      const route = parseRouteFromPath(`/project/${projectId}`);
      assert.equal(isProjectOverviewRoute(route), true);
    }

    assert.equal(isProjectOverviewRoute({ view: 'entry' }), false);
  });

  it('round-trips built routes through parseRouteFromPath cleanly', () => {
    const routes = [
      { view: 'entry' as const },
      { view: 'home' as const },
      { view: 'lab' as const },
      { view: 'playground' as const, projectId: 'basys3_fpga' },
      { view: 'project_overview' as const, projectId: 'blinky_uno' },
      { view: 'guide' as const, guideId: 'guide_startup' },
      { view: 'privacy' as const },
      { view: 'terms' as const },
      { view: 'about' as const },
      { view: 'contact' as const },
    ];

    for (const route of routes) {
      const path = buildPathForRoute(route);
      assert.deepEqual(parseRouteFromPath(path), route);
    }
  });

  it('triggers leave confirmation strictly when inside a workspace with unsaved work or active execution', () => {
    assert.equal(
      shouldPromptOnLeave({
        inWorkspace: false,
        hasUnsavedChanges: true,
        isSimulating: true,
        isJobRunning: true,
      }),
      false
    );
    assert.equal(
      shouldPromptOnLeave({
        inWorkspace: true,
        hasUnsavedChanges: false,
        isSimulating: false,
        isJobRunning: false,
      }),
      false
    );
    assert.equal(
      getLeavePromptReason({
        inWorkspace: true,
        hasUnsavedChanges: true,
        isSimulating: false,
        isJobRunning: false,
      }),
      'unsaved'
    );
    assert.equal(
      getLeavePromptReason({
        inWorkspace: true,
        hasUnsavedChanges: false,
        isSimulating: true,
        isJobRunning: false,
      }),
      'simulating'
    );
    assert.equal(
      getLeavePromptReason({
        inWorkspace: true,
        hasUnsavedChanges: false,
        isSimulating: false,
        isJobRunning: true,
      }),
      'job_running'
    );
    assert.equal(
      getLeavePromptReason({
        inWorkspace: true,
        hasUnsavedChanges: true,
        isSimulating: true,
        isJobRunning: false,
      }),
      'unsaved_and_running'
    );
  });

  it('returns plain-language copy and friendly target display labels', () => {
    const copy = getLeavePromptCopy('unsaved_and_running', 'the hub');
    assert.equal(copy.title, 'Save before leaving?');
    assert.equal(copy.saveLabel, 'Save & Leave');
    assert.equal(copy.stayLabel, 'Stay Here');
    assert.equal(getTargetDisplayLabel('blinky_uno'), 'Arduino Uno');
    assert.equal(getTargetDisplayLabel('basys3_fpga'), 'Basys 3 FPGA');
    assert.equal(getTargetDisplayLabel('unknown_board'), 'Workspace');
  });

  it('allows anonymous users into workspace and overview routes without a forced login wall', async () => {
    const { requiresAuthForRoute, resolveAuthorizedRoute } = await import('./navigationFlow');

    assert.equal(requiresAuthForRoute({ view: 'playground', projectId: 'basys3_fpga' }), false);
    assert.equal(requiresAuthForRoute({ view: 'project_overview', projectId: 'basys3_fpga' }), false);
    assert.equal(requiresAuthForRoute({ view: 'entry' }), false);
    assert.equal(requiresAuthForRoute({ view: 'home' }), false);

    const anonPlayground = resolveAuthorizedRoute(
      { view: 'playground', projectId: 'basys3_fpga' },
      false
    );
    assert.equal(anonPlayground.allowed, true);
    assert.deepEqual(anonPlayground.resolvedRoute, { view: 'playground', projectId: 'basys3_fpga' });
    assert.equal(anonPlayground.pendingProjectId, null);

    const anonOverview = resolveAuthorizedRoute(
      { view: 'project_overview', projectId: 'basys3_fpga' },
      false
    );
    assert.equal(anonOverview.allowed, true);
    assert.deepEqual(anonOverview.resolvedRoute, { view: 'project_overview', projectId: 'basys3_fpga' });
    assert.equal(anonOverview.pendingProjectId, null);

    const publicRoute = resolveAuthorizedRoute({ view: 'privacy' }, false);
    assert.equal(publicRoute.allowed, true);
    assert.deepEqual(publicRoute.resolvedRoute, { view: 'privacy' });
  });
});

