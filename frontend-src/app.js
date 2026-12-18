/**
 * ShipGuard frontend.
 * The bundled Forge bridge is used in a real Forge iframe. Standalone preview
 * calls only the local demo server; it never fabricates a fallback assessment.
 */
import { invoke, rovo } from '@forge/bridge';

let currentIssue = null;
let currentAssessment = null;
let latestAssessmentRequest = 0;

// A local preview is the only place where fixture endpoints exist. A Forge
// iframe must never turn a failed live invocation into local demo evidence.
const LOCAL_PREVIEW_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0']);
const isStandalonePreview = () => window.__SHIPGUARD_STANDALONE_DEMO__ === true
  || LOCAL_PREVIEW_HOSTS.has(window.location.hostname);

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#039;');

// Set up UI
document.addEventListener('DOMContentLoaded', () => {
  if (isStandalonePreview()) renderIssue('PROJ-1042');
  else {
    const selector = document.getElementById('issue-selector');
    if (selector) { selector.disabled = true; const box = selector.closest('.selector-box'); if (box) box.style.display = 'none'; }
  }

  // Tab switching
  document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.addEventListener('click', (e) => {
      document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-pane').forEach(p => p.style.display = 'none');

      e.target.classList.add('active');
      const targetPane = document.getElementById(e.target.dataset.tab);
      if (targetPane) targetPane.style.display = 'block';
    });
  });

  // Issue selector dropdown
  const issueSelect = document.getElementById('issue-selector');
  if (issueSelect) {
    issueSelect.addEventListener('change', (e) => {
      currentIssue = e.target.value;
      renderIssue(currentIssue);
    });
  }

  // Custom issue key audit button
  const customAuditBtn = document.getElementById('btn-custom-audit');
  const customInput = document.getElementById('custom-issue-input');
  if (customAuditBtn && customInput) {
    customAuditBtn.addEventListener('click', () => {
      const val = customInput.value.trim().toUpperCase();
      if (val) {
        currentIssue = val;
        renderIssue(currentIssue);
      }
    });
    customInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        customAuditBtn.click();
      }
    });
  }

  // Release membership assessment
  const releaseBtn = document.getElementById('btn-assess-release');
  const releaseInput = document.getElementById('release-version-input');
  if (releaseBtn && releaseInput) {
    releaseBtn.addEventListener('click', () => renderReleaseAssessment(releaseInput.value));
    releaseInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') releaseBtn.click();
    });
    renderReleaseAssessment(releaseInput.value);
  }

  // Post receipt button
  const postBtn = document.getElementById('btn-post-receipt');
  if (postBtn) {
    postBtn.addEventListener('click', postReceipt);
  }

  // Rovo simulation button
  const rovoBtn = document.getElementById('btn-run-rovo');
  if (rovoBtn) {
    rovoBtn.addEventListener('click', runRovoAgent);
  }

  // MCP execute button
  const mcpBtn = document.getElementById('btn-test-mcp');
  if (mcpBtn) {
    mcpBtn.addEventListener('click', runMcpTest);
  }
});

/**
 * Fetch issue assessment from Forge Bridge or local backend resolver
 */
async function fetchAssessment(issueKey) {
  // Forge Custom UI: the resolver is the only live data path.
  try {
    return await invoke('getIssueBlastRadius', { issueKey });
  } catch (bridgeError) {
    if (!isStandalonePreview()) {
      throw new Error(`Forge did not return a verified assessment for ${issueKey}: ${bridgeError.message}`);
    }

    // Standalone local preview: server.js deliberately returns demo fixtures.
    try {
      const res = await fetch('/api/resolver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          functionKey: 'getIssueBlastRadius',
          payload: { issueKey }
        })
      });
      if (!res.ok) throw new Error(`Local resolver returned HTTP ${res.status}`);
      return await res.json();
    } catch (localError) {
      throw new Error(`No assessment was produced for ${issueKey}. Forge error: ${bridgeError.message}. Local preview error: ${localError.message}.`);
    }
  }
}

async function fetchReleaseAssessment(rawVersion) {
  const releaseVersion = String(rawVersion || '').trim();
  if (!releaseVersion) throw new Error('Enter a Jira release version before assessing it.');

  try {
    return await invoke('getReleaseDashboard', { version: releaseVersion });
  } catch (bridgeError) {
    if (!isStandalonePreview()) {
      throw new Error(`Forge did not return a verified release assessment for ${releaseVersion}: ${bridgeError.message}`);
    }

    try {
      const res = await fetch('/api/resolver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          functionKey: 'getReleaseDashboard',
          payload: { version: releaseVersion }
        })
      });
      if (!res.ok) throw new Error(`Local resolver returned HTTP ${res.status}`);
      return await res.json();
    } catch (localError) {
      throw new Error(`No release assessment was produced for ${releaseVersion}. Forge error: ${bridgeError.message}. Local preview error: ${localError.message}.`);
    }
  }
}

async function renderReleaseAssessment(rawVersion) {
  const summary = document.getElementById('release-assessment-summary');
  const items = document.getElementById('release-assessment-items');
  const source = document.getElementById('release-source-indicator');
  if (!summary || !items || !source) return;

  summary.textContent = 'Assessing release membership and returned issue evidence…';
  items.textContent = '';
  source.textContent = 'ASSESSING…';
  source.className = 'pill-badge pill-yellow';

  let data;
  try {
    data = await fetchReleaseAssessment(rawVersion);
  } catch (error) {
    source.textContent = 'NO VERIFIED RELEASE RESULT';
    source.className = 'pill-badge pill-yellow';
    summary.textContent = error.message;
    items.textContent = 'No simulated release status was shown.';
    return;
  }

  const isLive = data.dataSource === 'teamwork-graph-live';
  source.textContent = isLive ? 'LIVE TEST-ORG GRAPH DATA' : 'DEMO FIXTURE — NOT LIVE TENANT DATA';
  source.className = `pill-badge ${isLive ? 'pill-green' : 'pill-yellow'}`;

  if (data.status === 'EVIDENCE_UNAVAILABLE') {
    summary.textContent = data.message || `No issue evidence was returned for ${data.releaseVersion}. This is not a ready-release verdict.`;
    const notice = document.createElement('div');
    notice.className = 'receipt-item risk';
    notice.textContent = data.evidence?.notice || 'Investigate release membership, granted scopes, and user access before drawing a conclusion.';
    items.appendChild(notice);
    return;
  }

  summary.textContent = `${data.releaseVersion}: ${data.totalTracked} issue${data.totalTracked === 1 ? '' : 's'} assessed · average risk ${data.avgScore}/100 · ${data.blockedCount} blocked · ${data.status}`;
  for (const assessment of data.assessments || []) {
    const row = document.createElement('div');
    row.className = `receipt-item ${assessment.status === 'RELEASE_BLOCKED' ? 'gap' : (assessment.status === 'SAFE_TO_SHIP' ? 'verified' : 'risk')}`;
    row.textContent = `${assessment.issueKey} — ${assessment.summary} (${assessment.score}/100, ${assessment.status.replace(/_/g, ' ')})`;
    items.appendChild(row);
  }
  // In Forge, audit only an issue returned by the live release-membership query.
  const firstLiveIssue = (data.assessments || []).find(item => /^[A-Z][A-Z0-9_]*-\d+$/.test(item.issueKey || ''));
  if (isLive && firstLiveIssue && firstLiveIssue.issueKey !== currentIssue) {
    currentIssue = firstLiveIssue.issueKey;
    await renderIssue(currentIssue);
  }
}

async function renderIssue(issueKey) {
  const requestId = ++latestAssessmentRequest;
  const dialScore = document.getElementById('dial-score');
  const dial = document.getElementById('dial');
  const scoreBadge = document.getElementById('score-badge');
  const titleDisplay = document.getElementById('issue-title-display');

  dialScore.textContent = '...';
  scoreBadge.textContent = 'ANALYZING...';
  const loadingSource = document.getElementById('data-source-indicator');
  if (loadingSource) { loadingSource.textContent = 'ANALYZING…'; loadingSource.className = 'pill-badge pill-blue'; }
  scoreBadge.className = 'score-badge badge-caution';

  let data;
  try {
    data = await fetchAssessment(issueKey);
  } catch (error) {
    if (requestId !== latestAssessmentRequest) return;
    currentAssessment = null;
    const sourceIndicator = document.getElementById('data-source-indicator');
    if (sourceIndicator) {
      sourceIndicator.textContent = 'NO VERIFIED GRAPH RESULT';
      sourceIndicator.className = 'pill-badge pill-yellow';
    }
    dialScore.textContent = '--';
    scoreBadge.className = 'score-badge badge-blocked';
    scoreBadge.textContent = 'NO VERIFIED RESULT';
    titleDisplay.textContent = `Audit unavailable for ${issueKey}`;
    document.getElementById('context-trail-container').textContent = error.message;
    document.getElementById('receipts-container').textContent = 'No simulated fallback was shown.';
    document.getElementById('donext-container').textContent = 'Configure the Forge persisted query or choose one of the standalone demo fixtures.';
    return;
  }
  if (requestId !== latestAssessmentRequest) return;
  currentAssessment = data;

  const sourceIndicator = document.getElementById('data-source-indicator');
  if (sourceIndicator) {
    const isLive = data.dataSource === 'teamwork-graph-live';
    sourceIndicator.textContent = isLive ? 'LIVE TEST-ORG GRAPH DATA' : 'DEMO FIXTURE — NOT LIVE TENANT DATA';
    sourceIndicator.className = `pill-badge ${isLive ? 'pill-green' : 'pill-yellow'}`;
  }

  // Header and title
  titleDisplay.textContent = `${data.issueKey}: ${data.summary}`;

  // Gauge animation
  dialScore.textContent = `${data.score}%`;
  const deg = (data.score / 100) * 360;
  dial.style.setProperty('--gauge-color', data.badgeColor);
  dial.style.setProperty('--gauge-deg', `${deg}deg`);
  dialScore.style.color = data.badgeColor;

  if (data.status === 'RELEASE_BLOCKED') {
    scoreBadge.className = 'score-badge badge-blocked';
    scoreBadge.textContent = '⛔ RELEASE BLOCKED';
  } else if (data.status === 'SAFE_TO_SHIP') {
    scoreBadge.className = 'score-badge badge-safe';
    scoreBadge.textContent = '✅ SAFE TO SHIP';
  } else {
    scoreBadge.className = 'score-badge badge-caution';
    scoreBadge.textContent = '⚠️ CAUTION REQUIRED';
  }

  // Context Trail
  const trailContainer = document.getElementById('context-trail-container');
  trailContainer.innerHTML = '';

  const trailSteps = [
    {
      icon: '📋',
      type: 'Jira Issue',
      title: `${data.issueKey} · ${data.status.replace(/_/g, ' ')}`,
      meta: `Score: ${data.score}% · ${data.blastRadiusCategory}`
    },
    {
      icon: '📘',
      type: 'Documentation / context links (type unverified)',
      title: data.receipts.find(r => r.category === 'Documentation')?.message || 'No documentation evidence returned',
      meta: 'Remote-link context only; document type and freshness not verified'
    },
    {
      icon: '⚡',
      type: 'Downstream Services',
      title: data.blockers.length > 0 ? `Blocker: ${data.blockers[0].target}` : 'Downstream services: not verified by current graph query',
      meta: data.blockers.length > 0 ? data.blockers[0].reason : 'No blocker returned; regression risk unknown'
    }
  ];

  trailSteps.forEach(step => {
    const stepEl = document.createElement('div');
    stepEl.className = 'trail-step';
    stepEl.innerHTML = `
      <div class="step-icon">${step.icon}</div>
      <div class="step-content">
        <div class="step-header">${escapeHtml(step.type)}</div>
        <div class="step-title">${escapeHtml(step.title)}</div>
        <div class="step-meta">${escapeHtml(step.meta)}</div>
      </div>
    `;
    trailContainer.appendChild(stepEl);
  });

  // Receipts List
  const receiptsContainer = document.getElementById('receipts-container');
  receiptsContainer.innerHTML = '';
  data.receipts.forEach(r => {
    const item = document.createElement('div');
    const isVerified = r.type === 'VERIFIED_OK';
    const isGap = r.type.startsWith('GAP_');
    item.className = `receipt-item ${isVerified ? 'verified' : (isGap ? 'gap' : 'risk')}`;
    item.innerHTML = `
      <div class="receipt-info">
        <span class="receipt-tag">${escapeHtml(r.category)}</span>
        <span class="receipt-text">${escapeHtml(r.message)}</span>
        <span class="receipt-id">${escapeHtml(r.receiptId)}</span>
      </div>
      <div class="receipt-impact ${isVerified ? 'impact-bonus' : 'impact-penalty'}">${escapeHtml(r.points)}</div>
    `;
    receiptsContainer.appendChild(item);
  });

  // Do Next Checklist
  const doNextContainer = document.getElementById('donext-container');
  doNextContainer.innerHTML = '';
  data.doNext.forEach(item => {
    const checkEl = document.createElement('div');
    checkEl.className = 'checklist-item';
    checkEl.innerHTML = `
      <input type="checkbox" id="chk-${Math.random().toString(36).substring(7)}" />
      <span>${escapeHtml(item)}</span>
    `;
    doNextContainer.appendChild(checkEl);
  });
}

async function postReceipt() {
  const btn = document.getElementById('btn-post-receipt');
  const originalText = btn.innerHTML;
  btn.innerHTML = 'Posting Receipt...';
  btn.disabled = true;

  try {
    if (!currentAssessment) {
      throw new Error('No verified assessment is available, so no receipt can be created.');
    }

    let receiptId;
    let postedLive = false;
    if (isStandalonePreview()) {
      const res = await fetch('/api/resolver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          functionKey: 'postReceiptToIssue',
          payload: { issueKey: currentIssue }
        })
      });
      if (!res.ok) throw new Error(`Local receipt endpoint returned HTTP ${res.status}`);
      const data = await res.json();
      receiptId = data?.receiptId;
    } else {
      const res = await invoke('postReceiptToIssue', {
        issueKey: currentIssue,
        receiptSummary: `ShipGuard assessed ${currentIssue} at ${currentAssessment.score}% risk.`
      });
      if (!res?.success || !res?.receiptId || res.dataSource !== 'jira-live') {
        throw new Error('Jira did not confirm that the receipt was posted.');
      }
      receiptId = res.receiptId;
      postedLive = true;
    }

    const toast = document.getElementById('receipt-toast');
    toast.style.display = 'block';
    toast.textContent = postedLive
      ? `Receipt posted to Jira for ${currentIssue} (Receipt ID: ${receiptId})`
      : `Demo receipt generated locally for ${currentIssue}; it was not posted to Jira (Receipt ID: ${receiptId})`;
    setTimeout(() => { toast.style.display = 'none'; }, 4000);
  } catch (error) {
    const toast = document.getElementById('receipt-toast');
    toast.style.display = 'block';
    toast.textContent = `Receipt was not posted: ${error.message}`;
    setTimeout(() => { toast.style.display = 'none'; }, 5000);
  } finally {
    btn.innerHTML = originalText;
    btn.disabled = false;
  }
}

async function runRovoAgent() {
  const btn = document.getElementById('btn-run-rovo');
  const terminal = document.getElementById('rovo-terminal');
  const originalText = btn?.innerHTML;

  if (isStandalonePreview()) {
    terminal.textContent = 'Rovo Agent launch is available only inside the deployed Forge app. This standalone preview does not simulate a live Rovo invocation.';
    return;
  }

  const issueKey = currentAssessment?.issueKey || currentIssue;
  if (!issueKey) {
    terminal.textContent = 'No Jira issue is currently selected. Open ShipGuard from a Jira issue page first.';
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Opening Rovo Chat…';
  }

  try {
    const enabled = await rovo.isEnabled();
    if (!enabled) throw new Error('Rovo is not enabled for this Atlassian site or current user.');

    await rovo.open({
      type: 'forge',
      agentName: 'ShipGuard Sentinel',
      agentKey: 'shipguard-sentinel-agent',
      prompt: 'Assess Jira issue ' + issueKey + ' for release readiness. Invoke the relevant ShipGuard actions and use only evidence returned by the deployed Forge app and Teamwork Graph. Report the risk score, blockers, receipts, and missing evidence. Never treat missing documentation, service inventory, or CI/PR data as a passing check. Do not claim SAFE_TO_SHIP unless the returned evidence supports it.'
    });

    terminal.textContent = 'Opened the deployed ShipGuard Sentinel Forge agent in Rovo Chat for ' + issueKey + '. Chat launch is confirmed; the assessment result will appear in Rovo Chat after the agent invokes its actions.';
  } catch (error) {
    terminal.textContent = 'Rovo Agent could not be opened: ' + error.message;
  } finally {
    if (btn) {
      btn.innerHTML = originalText;
      btn.disabled = false;
    }
  }
}

async function runMcpTest() {
  const terminal = document.getElementById('mcp-terminal');
  terminal.innerHTML = `<span style="color: #6B778C;">Calling ShipGuard MCP Server: tools/call calculate_blast_radius...</span>`;

  const rpcBody = {
        jsonrpc: '2.0',
        id: 'req-01',
        method: 'tools/call',
        params: {
          name: 'calculate_blast_radius',
          arguments: { issueKey: currentIssue }
        }
      };
  try {
    // Inside Forge, dispatch through the resolver (live mode). The
    // standalone preview has no Forge bridge and uses /api/mcp instead.
    try {
      const json = await invoke('mcpJsonRpc', rpcBody);
      terminal.textContent = JSON.stringify(json, null, 2);
      return;
    } catch (bridgeError) {
      if (!isStandalonePreview()) throw bridgeError;
    }
    const res = await fetch('/api/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'req-01',
        method: 'tools/call',
        params: {
          name: 'calculate_blast_radius',
          arguments: { issueKey: currentIssue }
        }
      })
    });
    const json = await res.json();
    terminal.textContent = JSON.stringify(json, null, 2);
  } catch (err) {
    terminal.textContent = `[MCP request failed — no fallback response was fabricated]
${err.message}`;
  }
}
