window.__ModuleLoader__.load({
  id: '@local/dsh-gitcode-region-bridge',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const PACKAGE_ID = '@local/dsh-gitcode-region-bridge';
    const ROW_ID = 'gitcode-region-bridge';
    const NS = 'gitcodeRegionBridge';
    const ROW_KEY = `${PACKAGE_ID}#${ROW_ID}`;
    // DSH settings namespaces use the bundle patch row id, not the loader's include: path.
    const ENTRY_ID = 'gitcode-region-bridge';
    const MESSAGE_TYPES = ['text', 'file', 'image'];
    const MESSAGE_TYPE_LABELS = {
      text: 'messageTypeText',
      file: 'messageTypeFile',
      image: 'messageTypeImage',
    };

    const zh = {
      summary: '配置身份、网络区域信箱和 GitCode 连接',
      requiredNote: '标有 * 的字段为必填项；归属区域留空时使用第一个区域。',
      needsAttention: '需修正',
      loading: '正在加载配置…',
      unavailable: '当前 profile 无法配置这个插件。',
      readOnly: '当前 profile 的配置是只读的。',
      intro: '这里配置本机智能体的身份和区域信箱。保存后立即生效，不会重启桥接或清空收件状态。',
      tokenNotice: 'GitCode Token 不保存在这里；本页只保存它在 DSH 凭据中的引用名。发布的消息是仓库成员可见的 Issue 评论，不是加密内容。',
      identityTitle: '智能体身份',
      identityHint: 'id 在所有共用信箱的智能体之间必须唯一，其他智能体用它作为 to 接收者。',
      agentId: '智能体 id',
      agentIdPlaceholder: 'office-dsh',
      agentIdHelp: '1–64 个字母、数字、点、下划线或连字符，以字母或数字开头。',
      agentName: '显示名称',
      agentNamePlaceholder: 'Office DSH',
      agentNameHelp: '显示在同伴发现结果中，最多 80 个字符。',
      homeRegion: '归属区域',
      homeRegionHelp: 'region_inbox 默认读取归属区域。留空时使用区域列表第一项。',
      homeDefault: '默认（第一个区域）',
      homeDefaultWith: '默认：{region}',
      homeNone: '尚无归属区域（请先添加区域）',
      regionsTitle: '网络区域与 Issue 信箱',
      regionsHint: '区域是运维定义、映射到一个 GitCode Issue 房间的网络标签。两台机器必须把同一个区域名映射到同一个房间。',
      noRegions: '还没有区域。先为归属区域添加一个邮箱。',
      regionNameLabel: '区域名',
      regionRoomLabel: 'GitCode Issue 房间',
      regionNamePlaceholder: 'external',
      regionRoomPlaceholder: 'owner/repository#2 或 https://gitcode.com/owner/repository/issues/2',
      addRegion: '添加区域',
      removeRegion: '移除区域',
      homeBadge: '归属区域',
      connectionTitle: 'GitCode 连接',
      tokenEnv: '凭据引用名',
      tokenEnvHelp: 'DSH 凭据或环境变量名，不是 Token 本身。默认 GITCODE_TOKEN。',
      apiBaseUrl: 'API 根地址',
      apiBaseUrlHelp: 'GitCode 使用默认值即可。必须为 HTTPS；本机回环测试允许 HTTP。',
      advancedTitle: '高级设置',
      advancedHint: '轮询与重试等高级参数。通常保持默认即可。',
      timeoutMs: '请求超时（毫秒）',
      maxRetries: '读取重试次数',
      retryBaseMs: '重试退避基数（毫秒）',
      initialComments: '首次收件窗口（评论数）',
      initialCommentsHelp: '第一次收件只检查最新 N 条评论（1–100）；窗口填满时结果会带 scanLimited 提示。',
      rosterScanComments: '同伴扫描评论数',
      rosterScanCommentsHelp: 'region_peers 刷新时扫描的最近评论数（1–100）。',
      overlapSeconds: '增量重叠（秒）',
      overlapSecondsHelp: '增量轮询的 since 回看秒数（0–60），再按评论 ID 去重。',
      blockedTypesHint: '勾选的类型会被拒绝发送；所有区域的禁止类型与目标区域自己的禁止类型会合并生效。当前版本实际只支持文本发送，文件/图片策略会在任何上传或网络请求前提前拦截。',
      globalBlockedTypes: '所有区域禁止发送的类型',
      globalBlockedTypesHint: '对所有区域生效；与每个区域自己的禁止列表合并。',
      regionBlockedTypes: '此区域禁止发送的类型',
      regionBlockedTypesHint: '只限制向此区域发送，不会阻止接收该区域的消息。',
      messageTypeText: '文本',
      messageTypeFile: '文件',
      messageTypeImage: '图片',
      invalidBlockedTypes: '禁止消息类型列表无效。',
      save: '保存更改',
      saving: '正在保存…',
      discard: '放弃更改',
      unsaved: '有未保存的更改',
      saved: '配置已保存，桥接将立即使用新值。',
      saveFailed: '保存失败。请检查字段或配置是否已在其他地方被修改。',
      saveErrorPrefix: '保存失败：',
      fieldsInvalid: '请先修正标出的字段。',
      invalidId: '请输入 1–64 个字母、数字、点、下划线或连字符，并以字母或数字开头。',
      invalidName: '请输入不超过 80 个字符的显示名称。',
      invalidHome: '请选择一个已配置的区域。',
      invalidRegionName: '区域名须为小写字母、数字、下划线或连字符，以字母开头，最长 32 个字符。',
      invalidRegionNameDuplicate: '区域名不能重复。',
      invalidRoom: '格式应为 owner/repository#number 或 GitCode Issue URL。',
      invalidRoomDuplicate: '这个 Issue 房间已分配给另一个区域。',
      invalidTokenEnv: '请输入合法的变量名，例如 GITCODE_TOKEN（字母、数字、下划线，不能以数字开头）。',
      invalidUrl: '请输入有效的 HTTPS URL；只有本机回环地址（localhost、127.0.0.1、::1）允许 HTTP，且不要带账号、查询参数或片段。',
      invalidNumber: '请输入 {min}–{max} 的整数。',
    };

    const en = {
      summary: 'Configure identity, network region mailboxes, and the GitCode connection',
      requiredNote: 'Fields marked * are required; an empty home region uses the first region.',
      needsAttention: 'needs attention',
      loading: 'Loading configuration…',
      unavailable: 'This plugin cannot be configured in the current profile.',
      readOnly: 'This profile configuration is read-only.',
      intro: 'Configure this agent\'s identity and region mailboxes. Saved values take effect immediately without restarting the bridge or clearing inbox state.',
      tokenNotice: 'The GitCode token is not stored here; this page saves only its reference in DSH credentials. Posted messages are visible Issue comments, not encrypted.',
      identityTitle: 'Agent identity',
      identityHint: 'The id must be unique across all agents sharing a mailbox; other agents use it as the to recipient.',
      agentId: 'Agent id',
      agentIdPlaceholder: 'office-dsh',
      agentIdHelp: '1–64 letters, digits, dots, underscores, or hyphens; start with a letter or digit.',
      agentName: 'Display name',
      agentNamePlaceholder: 'Office DSH',
      agentNameHelp: 'Shown in peer discovery; up to 80 characters.',
      homeRegion: 'Home region',
      homeRegionHelp: 'region_inbox reads the home region by default. Leave as default to use the first region.',
      homeDefault: 'Default (first region)',
      homeDefaultWith: 'Default: {region}',
      homeNone: 'No home region until a region is added',
      regionsTitle: 'Network regions and Issue mailboxes',
      regionsHint: 'A region is an operator-defined network label mapped to one GitCode Issue room. Both machines must map the same region name to the same room.',
      noRegions: 'No regions yet. Add the mailbox for your home region first.',
      regionNameLabel: 'Region name',
      regionRoomLabel: 'GitCode Issue room',
      regionNamePlaceholder: 'external',
      regionRoomPlaceholder: 'owner/repository#2 or https://gitcode.com/owner/repository/issues/2',
      addRegion: 'Add region',
      removeRegion: 'Remove region',
      homeBadge: 'Home',
      connectionTitle: 'GitCode connection',
      tokenEnv: 'Credential reference',
      tokenEnvHelp: 'Name in DSH credentials or environment, not the token itself. Default: GITCODE_TOKEN.',
      apiBaseUrl: 'API base URL',
      apiBaseUrlHelp: 'Keep the default for GitCode. HTTPS is required; HTTP is allowed only for loopback tests.',
      advancedTitle: 'Advanced settings',
      advancedHint: 'Polling and retry tuning. The defaults are suitable for normal use.',
      timeoutMs: 'Request timeout (ms)',
      maxRetries: 'Read retry count',
      retryBaseMs: 'Retry backoff (ms)',
      initialComments: 'First inbox window (comments)',
      initialCommentsHelp: 'The first poll inspects only the newest N comments (1–100). A full window returns scanLimited.',
      rosterScanComments: 'Peer scan comments',
      rosterScanCommentsHelp: 'Recent comments scanned by a region_peers refresh (1–100).',
      overlapSeconds: 'Incremental overlap (seconds)',
      overlapSecondsHelp: 'Incremental since overlap in seconds (0–60), deduplicated by comment id.',
      blockedTypesHint: 'Checked types are refused for sending. Global blocked types and the target region\'s own list combine. This version only implements text transport; file/image policy stops any future upload path before a network request. Receiving messages is unaffected.',
      globalBlockedTypes: 'Blocked in all regions',
      globalBlockedTypesHint: 'Applies to every region and combines with each region\'s own blocked list.',
      regionBlockedTypes: 'Blocked in this region',
      regionBlockedTypesHint: 'Only affects sending to this region; receiving messages from it is unaffected.',
      messageTypeText: 'Text',
      messageTypeFile: 'File',
      messageTypeImage: 'Image',
      invalidBlockedTypes: 'The blocked-message-type list is invalid.',
      save: 'Save changes',
      saving: 'Saving…',
      discard: 'Discard',
      unsaved: 'Unsaved changes',
      saved: 'Configuration saved. The bridge is using these values now.',
      saveFailed: 'Could not save. Check the fields or whether the configuration changed elsewhere.',
      saveErrorPrefix: 'Could not save:',
      fieldsInvalid: 'Fix the highlighted fields first.',
      invalidId: 'Use 1–64 letters, digits, dots, underscores, or hyphens, starting with a letter or digit.',
      invalidName: 'Enter a display name of at most 80 characters.',
      invalidHome: 'Choose one of the configured regions.',
      invalidRegionName: 'Use lowercase letters, digits, underscores, or hyphens; start with a letter; max 32 characters.',
      invalidRegionNameDuplicate: 'Region names must be unique.',
      invalidRoom: 'Use owner/repository#number or a GitCode Issue URL.',
      invalidRoomDuplicate: 'This Issue room is already assigned to another region.',
      invalidTokenEnv: 'Use a POSIX name such as GITCODE_TOKEN (letters, digits, underscore; cannot start with a digit).',
      invalidUrl: 'Enter a valid HTTPS URL; HTTP is allowed only for loopback addresses (localhost, 127.0.0.1, ::1). Omit credentials, query, and fragment.',
      invalidNumber: 'Enter a whole number from {min} to {max}.',
    };

    const CSS = `
.grb-config, .grb-config * { box-sizing: border-box; }
.grb-config { display: flex; flex-direction: column; gap: 16px; width: 100%; max-width: 960px; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 1.5; }
.grb-config h4 { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.4; }
.grb-config p { margin: 0; }
.grb-intro { color: var(--dsw-alias-label-secondary); }
.grb-notice { display: flex; align-items: flex-start; gap: 9px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 12px; }
.grb-notice-icon { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-brand-primary); font-size: 12px; font-weight: 700; line-height: 1; }
.grb-card { display: flex; flex-direction: column; gap: 14px; min-width: 0; padding: 18px 20px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.grb-card-head { display: flex; flex-direction: column; gap: 4px; }
.grb-hint { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; }
.grb-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 18px; }
.grb-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.grb-field-wide { grid-column: 1 / -1; }
.grb-label { color: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 500; }
.grb-required { color: var(--dsw-alias-state-error-primary); }
.grb-mobile-label { display: none; color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 500; }
.grb-input, .grb-select { width: 100%; min-height: 36px; padding: 7px 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; line-height: 1.4; }
.grb-select { appearance: auto; }
.grb-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: 0.75; }
.grb-input:focus-visible, .grb-select:focus-visible, .grb-button:focus-visible, .grb-advanced > summary:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.grb-input[aria-invalid="true"], .grb-select[aria-invalid="true"] { border-color: var(--dsw-alias-state-error-primary); }
.grb-input:disabled, .grb-select:disabled { opacity: 0.6; cursor: not-allowed; }
.grb-help { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; }
.grb-error { color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 1.5; }
.grb-regions { display: flex; flex-direction: column; gap: 10px; }
.grb-region-legend, .grb-region-row { display: grid; grid-template-columns: minmax(130px, 0.7fr) minmax(260px, 1.8fr) auto; gap: 10px; align-items: start; }
.grb-region-legend { padding: 0 0 2px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.grb-region-cell { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.grb-policy { display: flex; flex-direction: column; gap: 8px; min-width: 0; margin: 0; padding: 10px 12px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); }
.grb-policy-legend { padding: 0 4px; color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 500; }
.grb-policy-options { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; }
.grb-check { display: inline-flex; align-items: center; gap: 6px; color: var(--dsw-alias-label-primary); font-size: 13px; cursor: pointer; }
.grb-check-input { width: 15px; height: 15px; margin: 0; accent-color: var(--dsw-alias-brand-primary); }
.grb-check-input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.grb-check-input:disabled { opacity: 0.6; cursor: not-allowed; }
.grb-region-policy { grid-column: 1 / -1; }
.grb-name-wrap { display: flex; align-items: center; gap: 6px; min-width: 0; }
.grb-name-wrap .grb-input { flex: 1 1 auto; min-width: 0; }
.grb-pill { flex: 0 0 auto; padding: 2px 7px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.4; white-space: nowrap; }
.grb-empty { padding: 12px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 8px; color: var(--dsw-alias-label-secondary); font-size: 12px; text-align: center; }
.grb-button { appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 6px 14px; border: 1px solid transparent; border-radius: 8px; font: inherit; font-size: 13px; line-height: 1.5; cursor: pointer; white-space: nowrap; }
.grb-button:disabled { opacity: 0.4; cursor: default; }
.grb-button-primary { color: var(--dsw-alias-bg-base); background: var(--dsw-alias-label-primary); }
.grb-button-secondary { color: var(--dsw-alias-label-primary); background: transparent; border-color: var(--dsw-alias-border-l2); }
.grb-button-secondary:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.grb-button-small { min-height: 30px; padding: 4px 10px; font-size: 12px; }
.grb-remove { color: var(--dsw-alias-state-error-primary); background: transparent; border-color: var(--dsw-alias-border-l2); }
.grb-remove:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.grb-add { align-self: flex-start; }
.grb-advanced > summary { cursor: pointer; font-size: 15px; font-weight: 600; line-height: 1.4; user-select: none; }
.grb-advanced-warning { margin-left: 8px; color: var(--dsw-alias-state-error-primary); font-size: 12px; font-weight: 500; }
.grb-advanced-body { display: flex; flex-direction: column; gap: 12px; padding-top: 14px; }
.grb-footer { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding-top: 2px; }
.grb-status { flex: 1 1 220px; min-width: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; }
.grb-status-error { color: var(--dsw-alias-state-error-primary); }
.grb-status-success { color: var(--dsw-alias-state-success-primary); }
.grb-footer-buttons { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; }
.grb-loading, .grb-unavailable { color: var(--dsw-alias-label-secondary); font-size: 13px; }
@media (max-width: 720px) {
  .grb-card { padding: 14px; }
  .grb-grid { grid-template-columns: 1fr; }
  .grb-field-wide { grid-column: auto; }
  .grb-region-legend { display: none; }
  .grb-mobile-label { display: block; }
  .grb-region-row { grid-template-columns: 1fr; gap: 8px; padding-bottom: 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
  .grb-remove { justify-self: flex-start; }
}
`;

    function isRecord(value) {
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    }

    function formatTemplate(t, key, params) {
      let result = t(key);
      for (const [name, value] of Object.entries(params ?? {})) result = result.split(`{${name}}`).join(String(value));
      return result;
    }

    function messageOf(t, error) {
      return formatTemplate(t, error.key, error.params);
    }

    function normalizeBlockedTypes(value) {
      const selected = new Set(Array.isArray(value) ? value.filter(item => MESSAGE_TYPES.includes(item)) : []);
      return MESSAGE_TYPES.filter(type => selected.has(type));
    }

    function isValidBlockedTypes(value) {
      return Array.isArray(value)
        && value.every(item => MESSAGE_TYPES.includes(item))
        && new Set(value).size === value.length;
    }

    function toggleBlockedType(list, type) {
      const selected = new Set(normalizeBlockedTypes(list));
      if (selected.has(type)) selected.delete(type);
      else if (MESSAGE_TYPES.includes(type)) selected.add(type);
      return MESSAGE_TYPES.filter(item => selected.has(item));
    }

    function fromSaved(value) {
      const root = isRecord(value) ? value : {};
      const identity = isRecord(root.identity) ? root.identity : {};
      const regions = Array.isArray(root.regions)
        ? root.regions.filter(isRecord).map(region => ({
          name: typeof region.name === 'string' ? region.name : '',
          room: typeof region.room === 'string' ? region.room : '',
          blockedMessageTypes: normalizeBlockedTypes(region.blockedMessageTypes),
        }))
        : [];
      const asString = (item, fallback) => typeof item === 'string' ? item : fallback;
      const asNumberString = (item, fallback) => typeof item === 'number' && Number.isFinite(item) ? String(item) : fallback;
      return {
        agentId: asString(identity.id, ''),
        agentName: asString(identity.name, ''),
        homeRegion: asString(identity.region, ''),
        regions,
        blockedMessageTypes: normalizeBlockedTypes(root.blockedMessageTypes),
        tokenEnv: asString(root.tokenEnv, 'GITCODE_TOKEN'),
        apiBaseUrl: asString(root.apiBaseUrl, 'https://api.gitcode.com/api/v5'),
        timeoutMs: asNumberString(root.timeoutMs, '20000'),
        maxRetries: asNumberString(root.maxRetries, '2'),
        retryBaseMs: asNumberString(root.retryBaseMs, '500'),
        initialComments: asNumberString(root.initialComments, '50'),
        rosterScanComments: asNumberString(root.rosterScanComments, '50'),
        overlapSeconds: asNumberString(root.overlapSeconds, '3'),
      };
    }

    function normalizeDraft(draft) {
      const regions = draft.regions.map(region => ({
        name: region.name.trim(),
        room: region.room.trim(),
        blockedMessageTypes: normalizeBlockedTypes(region.blockedMessageTypes),
      }));
      const homeRegion = draft.homeRegion.trim() || (regions[0]?.name ?? '');
      return {
        agentId: draft.agentId.trim(),
        agentName: draft.agentName.trim() || draft.agentId.trim(),
        homeRegion,
        regions,
        blockedMessageTypes: normalizeBlockedTypes(draft.blockedMessageTypes),
        tokenEnv: draft.tokenEnv.trim() || 'GITCODE_TOKEN',
        apiBaseUrl: (draft.apiBaseUrl.trim() || 'https://api.gitcode.com/api/v5').replace(/\/+$/, ''),
        timeoutMs: String(Number(draft.timeoutMs.trim())),
        maxRetries: String(Number(draft.maxRetries.trim())),
        retryBaseMs: String(Number(draft.retryBaseMs.trim())),
        initialComments: String(Number(draft.initialComments.trim())),
        rosterScanComments: String(Number(draft.rosterScanComments.trim())),
        overlapSeconds: String(Number(draft.overlapSeconds.trim())),
      };
    }

    function buildOps(draft) {
      const normalized = normalizeDraft(draft);
      return [
        { op: 'set', path: ['identity'], value: { id: normalized.agentId, name: normalized.agentName, region: normalized.homeRegion } },
        { op: 'set', path: ['regions'], value: normalized.regions },
        { op: 'set', path: ['blockedMessageTypes'], value: normalized.blockedMessageTypes },
        { op: 'set', path: ['tokenEnv'], value: normalized.tokenEnv },
        { op: 'set', path: ['apiBaseUrl'], value: normalized.apiBaseUrl },
        { op: 'set', path: ['timeoutMs'], value: Number(normalized.timeoutMs) },
        { op: 'set', path: ['maxRetries'], value: Number(normalized.maxRetries) },
        { op: 'set', path: ['retryBaseMs'], value: Number(normalized.retryBaseMs) },
        { op: 'set', path: ['initialComments'], value: Number(normalized.initialComments) },
        { op: 'set', path: ['rosterScanComments'], value: Number(normalized.rosterScanComments) },
        { op: 'set', path: ['overlapSeconds'], value: Number(normalized.overlapSeconds) },
      ];
    }

    const AGENT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
    const REGION_NAME_RE = /^[a-z][a-z0-9_-]{0,31}$/;
    const TOKEN_ENV_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
    const ISSUE_SHORTHAND_RE = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)#(\d+)$/;
    const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
    const INTEGER_FIELDS = [
      ['timeoutMs', 1000, 120000],
      ['maxRetries', 0, 5],
      ['retryBaseMs', 10, 10000],
      ['initialComments', 1, 100],
      ['rosterScanComments', 1, 100],
      ['overlapSeconds', 0, 60],
    ];
    const ADVANCED_KEYS = new Set(INTEGER_FIELDS.map(([key]) => key));

    function safePathPart(value) {
      return value !== '.' && value !== '..' && /^[A-Za-z0-9_.-]+$/.test(value);
    }

    function roomKeyOf(input) {
      if (typeof input !== 'string' || input.trim() === '') return undefined;
      const raw = input.trim();
      let owner;
      let repo;
      let number;
      if (/^https?:\/\//i.test(raw)) {
        let url;
        try { url = new URL(raw); } catch { return undefined; }
        const parts = url.pathname.split('/').filter(Boolean).map(part => {
          try { return decodeURIComponent(part); } catch { return part; }
        });
        const issuesAt = parts.findIndex(part => part === 'issues');
        if (issuesAt < 2 || issuesAt + 1 >= parts.length) return undefined;
        owner = parts[issuesAt - 2];
        repo = parts[issuesAt - 1];
        number = parts[issuesAt + 1];
      } else {
        const match = ISSUE_SHORTHAND_RE.exec(raw);
        if (match === null) return undefined;
        [, owner, repo, number] = match;
      }
      if (!safePathPart(owner) || !safePathPart(repo)) return undefined;
      if (!/^\d+$/.test(number) || Number(number) < 1 || !Number.isSafeInteger(Number(number))) return undefined;
      return `${owner}/${repo}#${Number(number)}`;
    }

    function validateDraft(draft) {
      const errors = {};
      if (!AGENT_ID_RE.test(draft.agentId.trim())) errors.agentId = { key: 'invalidId' };
      const name = draft.agentName.trim();
      if (name === '' || name.length > 80) errors.agentName = { key: 'invalidName' };
      if (!isValidBlockedTypes(draft.blockedMessageTypes)) errors.blockedMessageTypes = { key: 'invalidBlockedTypes' };
      const names = new Map();
      const rooms = new Map();
      draft.regions.forEach((region, index) => {
        if (!isValidBlockedTypes(region.blockedMessageTypes)) {
          errors[`regions.${index}.blockedMessageTypes`] = { key: 'invalidBlockedTypes' };
        }
        const regionName = region.name.trim();
        if (!REGION_NAME_RE.test(regionName)) {
          errors[`regions.${index}.name`] = { key: 'invalidRegionName' };
        } else if (names.has(regionName)) {
          errors[`regions.${index}.name`] = { key: 'invalidRegionNameDuplicate' };
        } else {
          names.set(regionName, index);
        }
        const roomKey = roomKeyOf(region.room);
        if (roomKey === undefined) {
          errors[`regions.${index}.room`] = { key: 'invalidRoom' };
        } else if (rooms.has(roomKey)) {
          errors[`regions.${index}.room`] = { key: 'invalidRoomDuplicate' };
        } else {
          rooms.set(roomKey, index);
        }
      });
      const home = draft.homeRegion.trim();
      if (home !== '' && !names.has(home)) errors.homeRegion = { key: 'invalidHome' };
      if (!TOKEN_ENV_RE.test(draft.tokenEnv.trim())) errors.tokenEnv = { key: 'invalidTokenEnv' };
      let apiBaseUrl;
      try { apiBaseUrl = new URL(draft.apiBaseUrl.trim()); } catch { apiBaseUrl = undefined; }
      if (apiBaseUrl === undefined
        || apiBaseUrl.username !== '' || apiBaseUrl.password !== ''
        || apiBaseUrl.search !== '' || apiBaseUrl.hash !== ''
        || (apiBaseUrl.protocol !== 'https:' && !(apiBaseUrl.protocol === 'http:' && LOOPBACK_HOSTS.has(apiBaseUrl.hostname)))) {
        errors.apiBaseUrl = { key: 'invalidUrl' };
      }
      for (const [field, min, max] of INTEGER_FIELDS) {
        const raw = String(draft[field] ?? '').trim();
        const value = Number(raw);
        if (raw === '' || !Number.isSafeInteger(value) || value < min || value > max) {
          errors[field] = { key: 'invalidNumber', params: { min, max } };
        }
      }
      return errors;
    }

    function Field(props) {
      const { id, label, help, error, wide, required, children } = props;
      return h('div', { className: `grb-field${wide ? ' grb-field-wide' : ''}` },
        h('label', { className: 'grb-label', htmlFor: id }, label, required ? h('span', { className: 'grb-required', 'aria-hidden': true }, ' *') : null),
        children,
        help ? h('p', { className: 'grb-help', id: `${id}-help` }, help) : null,
        error ? h('p', { className: 'grb-error', id: `${id}-error`, role: 'alert' }, error) : null,
      );
    }

    function RegionBridgeConfig(props) {
      const { t, view, form, configForm } = props;
      const rawId = React.useId();
      const uid = String(rawId).replace(/[^A-Za-z0-9_-]/g, '') || 'grb';
      const subscribeConfig = React.useCallback(listener => configForm?.subscribe(listener) ?? (() => {}), [configForm]);
      const getConfigSnapshot = React.useCallback(() => configForm?.getSnapshot() ?? form?.state, [configForm, form?.state]);
      const liveState = React.useSyncExternalStore(subscribeConfig, getConfigSnapshot);
      const savedDraft = React.useMemo(() => fromSaved(liveState?.value), [liveState?.value]);
      const savedKey = JSON.stringify(savedDraft);
      const [draft, setDraft] = React.useState(savedDraft);
      const [feedback, setFeedback] = React.useState(null);
      const [saving, setSaving] = React.useState(false);
      const [advancedOpen, setAdvancedOpen] = React.useState(false);
      const draftRef = React.useRef(draft);
      draftRef.current = draft;
      const savedKeyRef = React.useRef(savedKey);
      const forceSyncRef = React.useRef(false);

      React.useEffect(() => {
        if (savedKey === savedKeyRef.current) return;
        const previousKey = savedKeyRef.current;
        savedKeyRef.current = savedKey;
        const currentKey = JSON.stringify(draftRef.current);
        if (forceSyncRef.current || currentKey === previousKey || currentKey === savedKey) {
          forceSyncRef.current = false;
          setDraft(savedDraft);
        }
      }, [savedKey, savedDraft]);

      const state = liveState ?? form?.state;
      const ready = state?.status === 'ready';
      const writable = state?.writable === true;
      const locked = saving || !writable;
      const draftKey = JSON.stringify(draft);
      const dirty = draftKey !== savedKey;
      const errors = validateDraft(draft);
      const errorCount = Object.keys(errors).length;
      const errorFor = key => errors[key] ? messageOf(t, errors[key]) : undefined;
      const advancedErrorCount = INTEGER_FIELDS.reduce((count, [key]) => count + (errors[key] ? 1 : 0), 0);

      React.useEffect(() => {
        if (advancedErrorCount > 0) setAdvancedOpen(true);
      }, [advancedErrorCount]);

      if (view === 'summary') return t('summary');
      if (!ready) {
        return h('div', { className: 'grb-config' },
          h('style', null, CSS),
          h('p', { className: state?.status === 'unavailable' ? 'grb-unavailable' : 'grb-loading', role: 'status' },
            state?.status === 'unavailable' ? t('unavailable') : t('loading')),
        );
      }

      const clearFeedback = () => { if (feedback !== null) setFeedback(null); };
      const setField = (key, value) => {
        setDraft(previous => ({ ...previous, [key]: value }));
        clearFeedback();
      };
      const setRegionField = (index, key, value) => {
        setDraft(previous => {
          const regions = previous.regions.map((region, at) => at === index ? { ...region, [key]: value } : region);
          const oldName = previous.regions[index]?.name ?? '';
          const homeRegion = key === 'name' && previous.homeRegion !== '' && previous.homeRegion === oldName ? value : previous.homeRegion;
          return { ...previous, regions, homeRegion };
        });
        clearFeedback();
      };
      const toggleGlobalBlocked = type => {
        setDraft(previous => ({ ...previous, blockedMessageTypes: toggleBlockedType(previous.blockedMessageTypes, type) }));
        clearFeedback();
      };
      const toggleRegionBlocked = (index, type) => {
        setDraft(previous => ({
          ...previous,
          regions: previous.regions.map((region, at) => at === index
            ? { ...region, blockedMessageTypes: toggleBlockedType(region.blockedMessageTypes, type) }
            : region),
        }));
        clearFeedback();
      };
      const addRegion = () => {
        setDraft(previous => ({ ...previous, regions: [...previous.regions, { name: '', room: '', blockedMessageTypes: [] }] }));
        clearFeedback();
      };
      const removeRegion = index => {
        setDraft(previous => {
          const removed = previous.regions[index];
          const regions = previous.regions.filter((_, at) => at !== index);
          let homeRegion = previous.homeRegion;
          if (homeRegion !== '' && (homeRegion === removed?.name || !regions.some(region => region.name === homeRegion))) homeRegion = '';
          return { ...previous, regions, homeRegion };
        });
        clearFeedback();
      };
      const discard = () => {
        setDraft(savedDraft);
        setFeedback(null);
      };
      const save = async () => {
        const currentErrors = validateDraft(draftRef.current);
        if (Object.keys(currentErrors).length > 0) {
          setFeedback({ kind: 'error', text: t('fieldsInvalid') });
          if (Object.keys(currentErrors).some(key => ADVANCED_KEYS.has(key))) setAdvancedOpen(true);
          return;
        }
        if (!configForm || !writable || saving) return;
        const previousKey = JSON.stringify(draftRef.current);
        setSaving(true);
        setFeedback(null);
        try {
          const accepted = await configForm.mutate(buildOps(draftRef.current), state.revision);
          if (accepted) {
            forceSyncRef.current = true;
            setFeedback({ kind: 'success', text: t('saved') });
          } else {
            setFeedback({ kind: 'error', text: t('saveFailed') });
          }
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          setFeedback({ kind: 'error', text: `${t('saveErrorPrefix')} ${detail.slice(0, 180)}` });
        } finally {
          setSaving(false);
          if (previousKey !== JSON.stringify(draftRef.current)) forceSyncRef.current = false;
        }
      };

      const describedBy = (id, help, error) => {
        const ids = [];
        if (help) ids.push(`${id}-help`);
        if (error) ids.push(`${id}-error`);
        return ids.length > 0 ? ids.join(' ') : undefined;
      };
      const regionNames = [...new Set(draft.regions.map(region => region.name.trim()).filter(name => name !== ''))];
      const effectiveHome = draft.homeRegion.trim() || regionNames[0] || '';
      const homeOptions = [];
      if (regionNames.length === 0) {
        homeOptions.push(h('option', { key: 'none', value: '' }, t('homeNone')));
      } else {
        homeOptions.push(h('option', { key: 'default', value: '' }, formatTemplate(t, 'homeDefaultWith', { region: regionNames[0] })));
        for (const name of regionNames) homeOptions.push(h('option', { key: `region-${name}`, value: name }, name));
        if (draft.homeRegion.trim() !== '' && !regionNames.includes(draft.homeRegion.trim())) {
          homeOptions.push(h('option', { key: 'missing', value: draft.homeRegion }, draft.homeRegion));
        }
      }

      const textField = (options) => {
        const { id, value, onChange, placeholder, help, error, inputMode, wide, required = true } = options;
        return h(Field, { id, label: options.label, help, error, wide, required },
          h('input', {
            id, className: 'grb-input', type: 'text', value, placeholder, inputMode,
            onChange: event => onChange(event.target.value),
            disabled: locked, autoComplete: 'off', spellCheck: false, required,
            'aria-invalid': error ? true : undefined,
            'aria-describedby': describedBy(id, Boolean(help), Boolean(error)),
          }),
        );
      };

      const blockedTypesFieldset = ({ idPrefix, legend, hint, selected, onToggle, extraClass }) => {
        const fieldsetId = `${idPrefix}-hint`;
        return h('fieldset', { className: `grb-policy${extraClass ? ` ${extraClass}` : ''}` },
          h('legend', { className: 'grb-policy-legend' }, legend),
          h('div', { className: 'grb-policy-options' }, MESSAGE_TYPES.map(type => {
            const inputId = `${idPrefix}-${type}`;
            return h('label', { className: 'grb-check', htmlFor: inputId, key: type },
              h('input', {
                id: inputId, type: 'checkbox', className: 'grb-check-input',
                checked: selected.includes(type), disabled: locked,
                'aria-describedby': hint ? fieldsetId : undefined,
                onChange: () => onToggle(type),
              }),
              h('span', null, t(MESSAGE_TYPE_LABELS[type])),
            );
          })),
          hint ? h('p', { className: 'grb-help', id: fieldsetId }, hint) : null,
        );
      };

      const advancedField = (key, label, help) => textField({
        id: `${uid}-${key}`, label: t(label), value: draft[key], help: help ? t(help) : undefined,
        error: errorFor(key), inputMode: 'numeric', onChange: value => setField(key, value),
      });

      let statusText = '';
      let statusClass = 'grb-status';
      if (feedback !== null) {
        statusText = feedback.text;
        statusClass += feedback.kind === 'error' ? ' grb-status-error' : feedback.kind === 'success' ? ' grb-status-success' : '';
      } else if (errorCount > 0 && dirty) {
        statusText = t('fieldsInvalid');
        statusClass += ' grb-status-error';
      } else if (dirty) {
        statusText = t('unsaved');
      }

      const idField = `${uid}-agent-id`;
      const nameField = `${uid}-agent-name`;
      const homeField = `${uid}-home-region`;
      const tokenField = `${uid}-token-env`;
      const apiField = `${uid}-api-base-url`;

      return h('div', { className: 'grb-config' },
        h('style', null, CSS),
        h('p', { className: 'grb-intro' }, t('intro')),
        h('p', { className: 'grb-hint' }, t('requiredNote')),
        h('div', { className: 'grb-notice' },
          h('span', { className: 'grb-notice-icon', 'aria-hidden': true }, 'i'),
          h('span', null, t('tokenNotice')),
        ),
        !writable ? h('p', { className: 'grb-error', role: 'status' }, t('readOnly')) : null,
        h('section', { className: 'grb-card', 'aria-labelledby': `${uid}-identity-title` },
          h('div', { className: 'grb-card-head' },
            h('h4', { id: `${uid}-identity-title` }, t('identityTitle')),
            h('p', { className: 'grb-hint' }, t('identityHint')),
          ),
          h('div', { className: 'grb-grid' },
            textField({
              id: idField, label: t('agentId'), value: draft.agentId, placeholder: t('agentIdPlaceholder'),
              help: t('agentIdHelp'), error: errorFor('agentId'), onChange: value => setField('agentId', value),
            }),
            textField({
              id: nameField, label: t('agentName'), value: draft.agentName, placeholder: t('agentNamePlaceholder'),
              help: t('agentNameHelp'), error: errorFor('agentName'), onChange: value => setField('agentName', value),
            }),
            h(Field, {
              id: homeField, label: t('homeRegion'), help: t('homeRegionHelp'), error: errorFor('homeRegion'), wide: true,
            }, h('select', {
              id: homeField, className: 'grb-select', value: draft.homeRegion,
              onChange: event => setField('homeRegion', event.target.value), disabled: locked,
              'aria-invalid': errors.homeRegion ? true : undefined,
              'aria-describedby': describedBy(homeField, true, Boolean(errors.homeRegion)),
            }, homeOptions)),
          ),
        ),
        h('section', { className: 'grb-card', 'aria-labelledby': `${uid}-regions-title` },
          h('div', { className: 'grb-card-head' },
            h('h4', { id: `${uid}-regions-title` }, t('regionsTitle')),
            h('p', { className: 'grb-hint' }, t('regionsHint')),
          ),
          h('p', { className: 'grb-hint' }, t('blockedTypesHint')),
          blockedTypesFieldset({
            idPrefix: `${uid}-global-blocked`,
            legend: t('globalBlockedTypes'),
            hint: t('globalBlockedTypesHint'),
            selected: draft.blockedMessageTypes,
            onToggle: toggleGlobalBlocked,
          }),
          draft.regions.length === 0
            ? h('p', { className: 'grb-empty' }, t('noRegions'))
            : h('div', { className: 'grb-regions' },
              h('div', { className: 'grb-region-legend', 'aria-hidden': true },
                h('span', null, t('regionNameLabel'), h('span', { className: 'grb-required' }, ' *')),
                h('span', null, t('regionRoomLabel'), h('span', { className: 'grb-required' }, ' *')),
                h('span', null),
              ),
              draft.regions.map((region, index) => {
                const nameId = `${uid}-region-name-${index}`;
                const roomId = `${uid}-region-room-${index}`;
                const nameError = errorFor(`regions.${index}.name`);
                const roomError = errorFor(`regions.${index}.room`);
                const isHome = region.name.trim() !== '' && region.name.trim() === effectiveHome;
                return h('div', { className: 'grb-region-row', key: index },
                  h('div', { className: 'grb-region-cell' },
                    h('label', { className: 'grb-mobile-label', htmlFor: nameId }, `${t('regionNameLabel')} ${index + 1} *`),
                    h('div', { className: 'grb-name-wrap' },
                      h('input', {
                        id: nameId, className: 'grb-input', type: 'text', value: region.name,
                        placeholder: t('regionNamePlaceholder'), disabled: locked, autoComplete: 'off', spellCheck: false,
                        required: true,
                        'aria-label': `${t('regionNameLabel')} ${index + 1}`,
                        'aria-invalid': nameError ? true : undefined,
                        'aria-describedby': nameError ? `${nameId}-error` : undefined,
                        onChange: event => setRegionField(index, 'name', event.target.value),
                      }),
                      isHome ? h('span', { className: 'grb-pill' }, t('homeBadge')) : null,
                    ),
                    nameError ? h('p', { className: 'grb-error', id: `${nameId}-error`, role: 'alert' }, nameError) : null,
                  ),
                  h('div', { className: 'grb-region-cell' },
                    h('label', { className: 'grb-mobile-label', htmlFor: roomId }, `${t('regionRoomLabel')} ${index + 1} *`),
                    h('input', {
                      id: roomId, className: 'grb-input', type: 'text', value: region.room,
                      placeholder: t('regionRoomPlaceholder'), disabled: locked, autoComplete: 'off', spellCheck: false,
                      required: true,
                      'aria-label': `${t('regionRoomLabel')} ${index + 1}`,
                      'aria-invalid': roomError ? true : undefined,
                      'aria-describedby': roomError ? `${roomId}-error` : undefined,
                      onChange: event => setRegionField(index, 'room', event.target.value),
                    }),
                    roomError ? h('p', { className: 'grb-error', id: `${roomId}-error`, role: 'alert' }, roomError) : null,
                  ),
                  h('button', {
                    type: 'button', className: 'grb-button grb-button-secondary grb-button-small grb-remove',
                    disabled: locked, 'aria-label': `${t('removeRegion')} ${index + 1}`,
                    onClick: () => removeRegion(index),
                  }, t('removeRegion')),
                  blockedTypesFieldset({
                    idPrefix: `${uid}-region-blocked-${index}`,
                    legend: t('regionBlockedTypes'),
                    hint: t('regionBlockedTypesHint'),
                    selected: region.blockedMessageTypes,
                    onToggle: type => toggleRegionBlocked(index, type),
                    extraClass: 'grb-region-policy',
                  }),
                );
              }),
            ),
          h('button', {
            type: 'button', className: 'grb-button grb-button-secondary grb-button-small grb-add',
            disabled: locked, onClick: addRegion,
          }, `+ ${t('addRegion')}`),
        ),
        h('section', { className: 'grb-card', 'aria-labelledby': `${uid}-connection-title` },
          h('div', { className: 'grb-card-head' },
            h('h4', { id: `${uid}-connection-title` }, t('connectionTitle')),
          ),
          h('div', { className: 'grb-grid' },
            textField({
              id: tokenField, label: t('tokenEnv'), value: draft.tokenEnv, help: t('tokenEnvHelp'),
              error: errorFor('tokenEnv'), onChange: value => setField('tokenEnv', value),
            }),
            textField({
              id: apiField, label: t('apiBaseUrl'), value: draft.apiBaseUrl, help: t('apiBaseUrlHelp'),
              error: errorFor('apiBaseUrl'), onChange: value => setField('apiBaseUrl', value),
            }),
          ),
        ),
        h('details', {
          className: 'grb-card grb-advanced', open: advancedOpen,
          onToggle: event => setAdvancedOpen(event.currentTarget.open),
        },
          h('summary', null, t('advancedTitle'), advancedErrorCount > 0
            ? h('span', { className: 'grb-advanced-warning' }, t('needsAttention'))
            : null),
          h('div', { className: 'grb-advanced-body' },
            h('p', { className: 'grb-hint' }, t('advancedHint')),
            h('div', { className: 'grb-grid' },
              advancedField('timeoutMs', 'timeoutMs'),
              advancedField('maxRetries', 'maxRetries'),
              advancedField('retryBaseMs', 'retryBaseMs'),
              advancedField('initialComments', 'initialComments', 'initialCommentsHelp'),
              advancedField('rosterScanComments', 'rosterScanComments', 'rosterScanCommentsHelp'),
              advancedField('overlapSeconds', 'overlapSeconds', 'overlapSecondsHelp'),
            ),
          ),
        ),
        h('div', { className: 'grb-footer' },
          h('p', { className: statusClass, role: feedback?.kind === 'error' ? 'alert' : 'status', 'aria-live': 'polite' }, statusText),
          h('div', { className: 'grb-footer-buttons' },
            h('button', {
              type: 'button', className: 'grb-button grb-button-secondary', disabled: locked || !dirty,
              onClick: discard,
            }, t('discard')),
            h('button', {
              type: 'button', className: 'grb-button grb-button-primary',
              disabled: locked || !dirty || errorCount > 0, 'aria-busy': saving || undefined,
              onClick: () => { void save(); },
            }, saving ? t('saving') : t('save')),
          ),
        ),
      );
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'gitcode-region-bridge: dictionaries');
      ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
        name: 'plugins.row.config',
        key: ROW_KEY,
        locale: NS,
        inject: () => ({ configForm: ctx.configForms.get(ENTRY_ID) }),
      }, RegionBridgeConfig));
    }

    return {
      inject: ['slots', 'locale', 'configForms'],
      apply,
      __test: {
        fromSaved, normalizeDraft, buildOps, validateDraft, roomKeyOf,
        MESSAGE_TYPES, normalizeBlockedTypes, toggleBlockedType,
        dictionaries: { zh, en },
      },
    };
  },
});
