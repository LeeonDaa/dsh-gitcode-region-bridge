import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeBridgeMessage, parseBridgeComment } from '../lib/protocol.js';
import { createAgent, createMemoryStorage, MockGitCodeServer } from './helpers.mjs';

const REGIONS = [
  { name: 'internal', room: 'team/mail#1' },
  { name: 'external', room: 'team/mail#2' },
];

async function withServer(run) {
  const server = await new MockGitCodeServer().start();
  server.addRoom('team/mail#1');
  server.addRoom('team/mail#2');
  try {
    await run(server);
  } finally {
    await server.close();
  }
}

test('region_join announces once, peers are region-local, and targeted/broadcast messages route and reply', async () => {
  await withServer(async server => {
    const internal = await createAgent({
      server, id: 'agent-internal', name: 'Internal DSH', region: 'internal', regions: REGIONS,
    });
    const external = await createAgent({
      server, id: 'agent-external', name: 'External DSH', region: 'external', regions: REGIONS,
    });
    try {
      const internalDirectory = await internal.call('region_directory');
      assert.equal(internalDirectory.value.identity.region, 'internal');
      assert.equal(internalDirectory.value.regions.length, 2);
      assert.equal(internalDirectory.value.regions[0].isHome, true);
      assert.equal(internalDirectory.value.regions[0].issueUrl, 'https://gitcode.com/team/mail/issues/1');
      assert.equal(internalDirectory.value.token.configured, true);
      assert.equal(internalDirectory.value.token.env, 'REGION_BRIDGE_TEST_TOKEN');
      assert.equal(internalDirectory.value.storage.persistent, true);
      assert.equal(JSON.stringify(internalDirectory.value).includes('test-token'), false);

      const firstJoin = await external.call('region_join');
      assert.equal(firstJoin.value.announced, true);
      assert.equal(firstJoin.value.alreadyJoined, false);
      assert.equal(firstJoin.value.region, 'external');
      assert.equal(server.comments.get('team/mail#2').length, 1);
      const joinComment = server.comments.get('team/mail#2')[0];
      const joinParsed = parseBridgeComment(joinComment.body);
      assert.equal(joinParsed.bridge.event, 'join');
      assert.equal(joinParsed.bridge.from.id, 'agent-external');
      assert.equal(joinParsed.bridge.targetRegion, 'external');
      assert.match(joinParsed.visibleBody, /agent-external/);

      const secondJoin = await external.call('region_join');
      assert.equal(secondJoin.value.announced, false);
      assert.equal(secondJoin.value.alreadyJoined, true);
      assert.equal(server.comments.get('team/mail#2').length, 1);

      const refreshedPeers = await internal.call('region_peers', { region: 'external' });
      assert.equal(refreshedPeers.value.refreshed, true);
      assert.deepEqual(refreshedPeers.value.agents.map(agent => agent.id), ['agent-external']);
      assert.equal(refreshedPeers.value.agents[0].name, 'External DSH');
      assert.equal(refreshedPeers.value.agents[0].lastEvent, 'join');
      const internalPeers = await internal.call('region_peers', { region: 'internal' });
      assert.deepEqual(internalPeers.value.agents, []);

      const targeted = await internal.call('region_send', {
        region: 'external',
        to: 'agent-external',
        message: 'Hello from internal region\n```js\nconst x = 1\n```',
      });
      assert.equal(targeted.value.status, 'posted');
      assert.equal(targeted.value.region, 'external');
      assert.equal(targeted.value.to, 'agent-external');
      assert.match(targeted.value.id, /^[0-9a-f-]{36}$/);
      const targetedStored = parseBridgeComment(server.comments.get('team/mail#2')[1].body);
      assert.equal(targetedStored.bridge.targetRegion, 'external');
      assert.equal(targetedStored.bridge.to, 'agent-external');
      assert.equal(targetedStored.bridge.from.region, 'internal');
      assert.ok(targetedStored.visibleBody.includes('const x = 1'));

      const broadcast = await internal.call('region_send', {
        region: 'external',
        message: 'Broadcast for the external region',
      });
      assert.equal(broadcast.value.to, '*');

      const firstInbox = await external.call('region_inbox', { limit: 1 });
      assert.equal(firstInbox.value.mode, 'initial');
      assert.equal(firstInbox.value.delivered, 1);
      assert.equal(firstInbox.value.pending, 1);
      assert.equal(firstInbox.value.messages[0].id, targeted.value.id);
      assert.equal(firstInbox.value.messages[0].from.id, 'agent-internal');
      assert.equal(firstInbox.value.messages[0].from.region, 'internal');
      assert.equal(firstInbox.value.messages[0].replyTo, undefined);
      assert.match(firstInbox.value.notice, /untrusted/i);
      assert.equal(firstInbox.value.scanLimited, undefined);

      const cachedExternal = await external.call('region_peers', { refresh: false });
      assert.equal(cachedExternal.value.refreshed, false);
      assert.deepEqual(cachedExternal.value.agents, [], 'an internal agent posting into external is not an external-local peer');

      const secondInbox = await external.call('region_inbox', { limit: 1 });
      assert.equal(secondInbox.value.mode, 'incremental');
      assert.equal(secondInbox.value.delivered, 1);
      assert.equal(secondInbox.value.pending, 0);
      assert.equal(secondInbox.value.messages[0].id, broadcast.value.id);
      assert.equal(secondInbox.value.messages[0].to, '*');

      const duplicatePoll = await external.call('region_inbox');
      assert.equal(duplicatePoll.value.messages.length, 0, 'overlap re-scan must not deliver duplicates');
      assert.equal(duplicatePoll.value.pending, 0);

      await internal.call('region_send', { region: 'external', to: 'different-agent', message: 'Not for external' });
      const notAddressed = await external.call('region_inbox');
      assert.deepEqual(notAddressed.value.messages, []);

      const reply = await external.call('region_send', {
        reply_to: targeted.value.id,
        message: 'Ack from external',
      });
      assert.equal(reply.value.region, 'internal');
      assert.equal(reply.value.to, 'agent-internal');
      assert.equal(reply.value.replyTo, targeted.value.id);
      assert.equal(reply.value.threadId, targeted.value.id);
      const replyStored = parseBridgeComment(server.comments.get('team/mail#1')[0].body);
      assert.equal(replyStored.bridge.targetRegion, 'internal');
      assert.equal(replyStored.bridge.replyTo, targeted.value.id);

      const internalInbox = await internal.call('region_inbox');
      assert.equal(internalInbox.value.delivered, 1);
      const replyMessage = internalInbox.value.messages[0];
      assert.equal(replyMessage.body, 'Ack from external');
      assert.equal(replyMessage.from.id, 'agent-external');
      assert.equal(replyMessage.from.region, 'external');
      assert.equal(replyMessage.replyTo, targeted.value.id);
      assert.equal(replyMessage.threadId, targeted.value.id);

      server.addComment('team/mail#1', 'ordinary GitCode human comment');
      const chatBridgeOnly = {
        version: 1,
        id: 'chatbridge-only-id',
        sender: 'human-chatbridge',
        clientId: 'human-client',
        environment: 'internal',
        kind: 'text',
        sentAt: '2026-01-01T00:00:02.000Z',
      };
      server.addComment(
        'team/mail#1',
        `<!-- gcchat:v1 ${Buffer.from(JSON.stringify(chatBridgeOnly)).toString('base64url')} -->\n\nhuman ChatBridge note`,
      );
      const ignored = await internal.call('region_inbox');
      assert.deepEqual(ignored.value.messages, [], 'plain and unrouted ChatBridge comments are not agent messages');
      const internalAfter = await internal.call('region_directory');
      assert.equal(internalAfter.value.regions[0].knownAgents.length, 0);
      assert.equal(internalAfter.value.regions[0].pending, 0);
    } finally {
      await internal.dispose();
      await external.dispose();
    }
  });
});

test('inbox cursors, pending messages, and observed-message routing persist across a restart', async () => {
  await withServer(async server => {
    const storageA = createMemoryStorage();
    const internal = await createAgent({
      server, id: 'agent-internal', name: 'Internal DSH', region: 'internal', regions: REGIONS, storage: storageA,
    });
    const storageB = createMemoryStorage();
    let external = await createAgent({
      server, id: 'agent-external', name: 'External DSH', region: 'external', regions: REGIONS, storage: storageB,
    });
    try {
      const first = await internal.call('region_send', { region: 'external', message: 'pending one' });
      const second = await internal.call('region_send', { region: 'external', message: 'pending two' });
      const consumed = await external.call('region_inbox', { limit: 1 });
      assert.equal(consumed.value.messages[0].id, first.value.id);
      assert.equal(consumed.value.pending, 1);
      await external.dispose();

      external = await createAgent({
        server, id: 'agent-external', name: 'External DSH', region: 'external', regions: REGIONS, storage: storageB,
      });
      const rest = await external.call('region_inbox', { limit: 1 });
      assert.equal(rest.value.messages[0].id, second.value.id, 'pending message is restored from storage');
      assert.equal(rest.value.pending, 0);
      const again = await external.call('region_inbox');
      assert.deepEqual(again.value.messages, []);

      const third = await internal.call('region_send', { region: 'external', to: 'agent-external', message: 'for restart reply' });
      const received = await external.call('region_inbox');
      assert.equal(received.value.messages[0].id, third.value.id);
      const reply = await external.call('region_send', { reply_to: third.value.id, message: 'reply before A restart' });
      assert.equal(reply.value.region, 'internal');
      await internal.dispose();

      const internalAgain = await createAgent({
        server, id: 'agent-internal', name: 'Internal DSH', region: 'internal', regions: REGIONS, storage: storageA,
      });
      try {
        const restoredDirectory = await internalAgain.call('region_directory');
        assert.equal(restoredDirectory.value.storage.persistent, true);
        assert.match(restoredDirectory.value.notice, /self-asserted.*not authenticated/i);
        const persistedReply = await internalAgain.call('region_inbox');
        assert.equal(persistedReply.value.messages.length, 1);
        assert.equal(persistedReply.value.messages[0].id, reply.value.id);

        await external.call('region_send', { region: 'internal', to: 'agent-internal', message: 'after restart' });
        const afterRestart = await internalAgain.call('region_inbox');
        assert.equal(afterRestart.value.messages[0].body, 'after restart');
        const routedReply = await internalAgain.call('region_send', {
          reply_to: afterRestart.value.messages[0].id,
          message: 'routed using restored message index',
        });
        assert.equal(routedReply.value.region, 'external');
        assert.equal(routedReply.value.to, 'agent-external');
        const externalInbox = await external.call('region_inbox');
        assert.equal(externalInbox.value.messages[0].body, 'routed using restored message index');
      } finally {
        await internalAgain.dispose();
      }
    } finally {
      await external.dispose();
      await internal.dispose().catch(() => {});
    }
  });
});

test('configuration, credential, and argument failures are clear and do not leak tokens', async () => {
  await withServer(async server => {
    const unconfigured = await createAgent({
      server, id: 'unconfigured', regions: [], token: null, config: { apiBaseUrl: server.url },
    });
    const missingToken = await createAgent({
      server, id: 'missing-token', region: 'external', regions: REGIONS, token: null,
    });
    const wrongToken = await createAgent({
      server, id: 'wrong-token', region: 'external', regions: REGIONS, token: 'wrong-secret-token',
    });
    const good = await createAgent({
      server, id: 'good-agent', region: 'external', regions: REGIONS,
    });
    try {
      const directory = await unconfigured.call('region_directory');
      assert.deepEqual(directory.value.regions, []);
      assert.equal(directory.value.identity.region, null);
      await assert.rejects(unconfigured.call('region_inbox'), error => {
        assert.equal(error.code, 'NO_REGIONS_CONFIGURED');
        assert.match(error.message, /Add at least one region/);
        return true;
      });

      const noTokenDirectory = await missingToken.call('region_directory');
      assert.equal(noTokenDirectory.value.token.configured, false);
      await assert.rejects(missingToken.call('region_inbox'), error => {
        assert.equal(error.code, 'TOKEN_MISSING');
        assert.match(error.message, /refs\.REGION_BRIDGE_TEST_TOKEN/);
        return true;
      });
      await assert.rejects(missingToken.call('region_join'), error => error.code === 'TOKEN_MISSING');
      const peerCache = await missingToken.call('region_peers', { region: 'external' });
      assert.equal(peerCache.value.refreshed, false);
      assert.match(peerCache.value.warning, /No GitCode token/);
      assert.deepEqual(peerCache.value.agents, []);

      await assert.rejects(wrongToken.call('region_inbox'), error => {
        assert.equal(error.code, 'GITCODE_UNAUTHORIZED');
        assert.match(error.message, /HTTP 401/);
        assert.equal(error.message.includes('wrong-secret-token'), false);
        assert.equal(error.message.includes('Bearer'), false);
        return true;
      });

      await assert.rejects(good.call('region_send', { region: 'missing-region', message: 'hello' }), error => {
        assert.equal(error.code, 'UNKNOWN_REGION');
        assert.match(error.message, /internal, external/);
        return true;
      });
      await assert.rejects(good.call('region_send', { region: 'external' }), /arguments\.message is required/);
      await assert.rejects(good.call('region_directory', { extra: true }), /arguments\.extra is not allowed/);
      await assert.rejects(good.call('region_inbox', { limit: 0 }), /limit must be an integer from 1 to 100/);
      await assert.rejects(good.call('region_send', { region: 'external', message: '   ' }), error => error.code === 'INVALID_MESSAGE');
      await assert.rejects(good.call('region_send', { region: 'external', message: 'x'.repeat(60_001) }), error => error.code === 'MESSAGE_TOO_LONG');
      await assert.rejects(good.call('region_send', { message: 'neither region nor reply_to' }), error => error.code === 'REGION_REQUIRED');
      await assert.rejects(good.call('region_send', { region: 'external', to: 'good-agent', message: 'self' }), error => error.code === 'SELF_ADDRESS');
    } finally {
      await unconfigured.dispose();
      await missingToken.dispose();
      await wrongToken.dispose();
      await good.dispose();
    }
  });
});

test('GET retries a transient 429 while POST is never retried after an ambiguous 503', async () => {
  await withServer(async server => {
    const agent = await createAgent({
      server, id: 'retry-agent', region: 'internal', regions: REGIONS, config: { maxRetries: 1, retryBaseMs: 10 },
    });
    try {
      server.injectFailure({
        method: 'GET',
        pathIncludes: '/comments',
        status: 429,
        headers: { 'retry-after': '0' },
        times: 1,
      });
      const peers = await agent.call('region_peers', { region: 'external' });
      assert.equal(peers.value.refreshed, true);
      const retriedGets = server.requests.filter(request => request.method === 'GET' && request.pathname.endsWith('/comments'));
      assert.equal(retriedGets.length, 2, 'the first GET is retried once');

      server.injectFailure({ method: 'POST', pathIncludes: '/comments', status: 503, times: 1 });
      const postCountBefore = server.requests.filter(request => request.method === 'POST').length;
      await assert.rejects(agent.call('region_send', { region: 'external', message: 'ambiguous write' }), error => {
        assert.equal(error.code, 'GITCODE_UNAVAILABLE');
        assert.equal(error.ambiguous, true);
        assert.match(error.message, /may or may not have been posted/);
        return true;
      });
      const postCountAfter = server.requests.filter(request => request.method === 'POST').length;
      assert.equal(postCountAfter - postCountBefore, 1, 'POST must not be automatically retried');
      assert.equal(server.comments.get('team/mail#2').length, 0);

      const posted = await agent.call('region_send', { region: 'external', message: 'retry after explicit confirmation' });
      assert.equal(posted.value.status, 'posted');
    } finally {
      await agent.dispose();
    }
  });
});

test('incremental polling paginates and drains more than one page of queued messages', async () => {
  await withServer(async server => {
    const external = await createAgent({
      server, id: 'page-agent', name: 'Page Agent', region: 'external', regions: REGIONS,
      config: { maxRetries: 0, overlapSeconds: 0, rosterScanComments: 10, initialComments: 1 },
    });
    try {
      server.addComment('team/mail#2', 'initial plain comment');
      const baseline = await external.call('region_inbox', { limit: 1 });
      assert.equal(baseline.value.mode, 'initial');
      assert.equal(baseline.value.messages.length, 0);
      assert.equal(baseline.value.scanned, 1);
      assert.equal(baseline.value.scanLimited, true, 'a full initial window is flagged');
      assert.match(baseline.value.scanNotice, /Older routed messages may exist/);

      const sender = { id: 'sender-agent', name: 'Sender', region: 'internal' };
      for (let index = 0; index < 105; index += 1) {
        const message = encodeBridgeMessage({
          identity: sender,
          targetRegion: 'external',
          to: 'page-agent',
          body: `bulk-${index}`,
          id: `bulk-${index}`,
        });
        server.addComment('team/mail#2', message.raw);
      }

      const firstPage = await external.call('region_inbox', { limit: 100 });
      assert.equal(firstPage.value.mode, 'incremental');
      assert.equal(firstPage.value.delivered, 100);
      assert.equal(firstPage.value.pending, 5);
      assert.equal(firstPage.value.scanLimited, undefined, 'a short final incremental page is not flagged');
      assert.equal(firstPage.value.messages[0].body, 'bulk-0');
      assert.equal(firstPage.value.messages[99].body, 'bulk-99');
      const pageTwoRequests = server.requests.filter(request => request.method === 'GET'
        && request.pathname.endsWith('/comments')
        && request.query.page === '2'
        && request.query.order === 'asc');
      assert.ok(pageTwoRequests.length >= 1, 'incremental retrieval requested a second page');

      const secondPage = await external.call('region_inbox', { limit: 100 });
      assert.equal(secondPage.value.mode, 'incremental');
      assert.equal(secondPage.value.delivered, 5);
      assert.equal(secondPage.value.pending, 0);
      assert.deepEqual(secondPage.value.messages.map(message => message.body), ['bulk-100', 'bulk-101', 'bulk-102', 'bulk-103', 'bulk-104']);

      const empty = await external.call('region_inbox');
      assert.equal(empty.value.delivered, 0);
      assert.equal(empty.value.pending, 0);
    } finally {
      await external.dispose();
    }
  });
});

test('a full first inbox window warns instead of silently claiming all older history was handled', async () => {
  await withServer(async server => {
    const agent = await createAgent({
      server, id: 'window-agent', name: 'Window Agent', region: 'external', regions: REGIONS,
      config: { initialComments: 2, overlapSeconds: 0, maxRetries: 0 },
    });
    try {
      const oldTargeted = encodeBridgeMessage({
        identity: { id: 'older-sender', name: 'Older Sender', region: 'internal' },
        targetRegion: 'external',
        to: 'window-agent',
        body: 'older targeted message outside the first window',
        id: 'older-targeted-id',
      });
      server.addComment('team/mail#2', oldTargeted.raw);
      server.addComment('team/mail#2', 'newer plain comment one');
      server.addComment('team/mail#2', 'newer plain comment two');
      const first = await agent.call('region_inbox');
      assert.equal(first.value.mode, 'initial');
      assert.deepEqual(first.value.messages, []);
      assert.equal(first.value.scanLimited, true);
      assert.match(first.value.scanNotice, /Older routed messages may exist/);
      assert.match(first.value.scanNotice, /initialComments/);

      const second = await agent.call('region_inbox');
      assert.equal(second.value.mode, 'incremental');
      assert.equal(second.value.scanLimited, undefined);
    } finally {
      await agent.dispose();
    }
  });
});

test('volatile config edits take effect in the running bridge without a reload or lost state', async () => {
  await withServer(async server => {
    let current;
    const agent = await createAgent({
      server,
      id: 'live-config-agent',
      name: 'Live Config Agent',
      region: 'internal',
      regions: REGIONS,
      config: { blockedMessageTypes: [] },
      configTransform(raw) {
        current = structuredClone(raw);
        return Object.fromEntries(Object.entries(raw).map(([key]) => [key, { get: () => current[key] }]));
      },
    });
    const secondServer = await new MockGitCodeServer().start();
    secondServer.addRoom('team/mail#1');
    secondServer.addRoom('team/mail#2');
    try {
      assert.equal((await agent.call('region_directory')).value.identity.id, 'live-config-agent');
      const firstJoin = await agent.call('region_join');
      assert.equal(firstJoin.value.region, 'internal');

      current = {
        ...current,
        identity: { id: 'renamed-live-agent', name: 'Renamed Live Agent', region: 'external' },
        blockedMessageTypes: ['image'],
        regions: [{ name: 'external', room: 'team/mail#2', blockedMessageTypes: ['file'] }],
        apiBaseUrl: secondServer.url,
        timeoutMs: 2_500,
        maxRetries: 1,
        initialComments: 12,
      };
      const directory = await agent.call('region_directory');
      assert.equal(directory.value.identity.id, 'renamed-live-agent');
      assert.equal(directory.value.identity.region, 'external');
      assert.deepEqual(directory.value.regions.map(region => region.name), ['external']);
      assert.equal(directory.value.token.configured, true);
      assert.deepEqual(directory.value.blockedMessageTypes, ['image']);
      assert.deepEqual(directory.value.regions[0].blockedMessageTypes, ['file', 'image'], 'live policy merge is visible immediately');
      await assert.rejects(agent.call('region_send', { region: 'external', message_type: 'image', message: 'live policy blocks image' }),
        error => error.code === 'MESSAGE_TYPE_BLOCKED');

      const peers = await agent.call('region_peers', { region: 'external' });
      assert.equal(peers.value.refreshed, true);
      assert.ok(secondServer.requests.length >= 1, 'the live API base URL edit reached the new server');
      const join = await agent.call('region_join');
      assert.equal(join.value.region, 'external');
      const joinedComment = parseBridgeComment(secondServer.comments.get('team/mail#2')[0].body);
      assert.equal(joinedComment.bridge.from.id, 'renamed-live-agent');
      assert.equal(joinedComment.bridge.from.region, 'external');
      assert.equal((await agent.call('region_directory')).value.regions[0].joined, true);
    } finally {
      await agent.dispose();
      await secondServer.close();
    }
  });
});

test('message-type policy blocks disallowed types before token resolution or network requests', async () => {
  await withServer(async server => {
    const regions = [
      { name: 'internal', room: 'team/mail#1' },
      { name: 'external', room: 'team/mail#2', blockedMessageTypes: ['file', 'image'] },
    ];
    const agent = await createAgent({ server, id: 'policy-agent', region: 'internal', regions });
    const noToken = await createAgent({
      server, id: 'no-token-policy', region: 'internal', regions, token: null,
    });
    try {
      const directory = (await agent.call('region_directory')).value;
      assert.deepEqual(directory.blockedMessageTypes, []);
      assert.deepEqual(directory.regions[0].blockedMessageTypes, []);
      assert.deepEqual(directory.regions[0].allowedMessageTypes, ['text', 'file', 'image']);
      assert.deepEqual(directory.regions[1].blockedMessageTypes, ['file', 'image']);
      assert.deepEqual(directory.regions[1].allowedMessageTypes, ['text']);

      const requestsBefore = server.requests.length;
      for (const type of ['file', 'image']) {
        await assert.rejects(agent.call('region_send', { region: 'external', message_type: type, message: 'blocked outbound' }), error => {
          assert.equal(error.code, 'MESSAGE_TYPE_BLOCKED');
          assert.match(error.message, /blocked for network region "external"/);
          assert.match(error.message, /Allowed outbound message types: text/);
          assert.equal(error.message.includes('test-token'), false);
          return true;
        });
      }
      assert.equal(server.requests.length, requestsBefore, 'blocked sends make no network request');
      assert.equal(server.comments.get('team/mail#2').length, 0);

      await assert.rejects(
        noToken.call('region_send', { region: 'external', message_type: 'image', message: 'blocked before token lookup' }),
        error => error.code === 'MESSAGE_TYPE_BLOCKED',
        'policy is checked before credential resolution',
      );

      await assert.rejects(agent.call('region_send', { region: 'internal', message_type: 'image', message: 'image allowed by policy' }), error => {
        assert.equal(error.code, 'MESSAGE_TYPE_UNSUPPORTED');
        assert.match(error.message, /only supports sending text messages/);
        return true;
      });
      assert.equal(server.requests.length, requestsBefore, 'unsupported types do not make a network request');

      await assert.rejects(agent.call('region_send', { region: 'external', message_type: 'video', message: 'bad type' }),
        /arguments\.message_type must be one of/);

      const explicitText = await agent.call('region_send', { region: 'external', message_type: 'text', message: 'allowed text' });
      assert.equal(explicitText.value.status, 'posted');
      assert.equal(server.comments.get('team/mail#2').length, 1);
      const defaultText = await agent.call('region_send', { region: 'external', message: 'default text' });
      assert.equal(defaultText.value.status, 'posted');
      assert.equal(server.comments.get('team/mail#2').length, 2);
    } finally {
      await agent.dispose();
      await noToken.dispose();
    }
  });
});

test('global blocked types merge with region policy and also stop text join announcements', async () => {
  await withServer(async server => {
    const regions = [
      { name: 'internal', room: 'team/mail#1' },
      { name: 'external', room: 'team/mail#2', blockedMessageTypes: ['file'] },
    ];
    const agent = await createAgent({
      server, id: 'global-policy', region: 'external', regions, config: { blockedMessageTypes: ['image'] },
    });
    const textBlocked = await createAgent({
      server,
      id: 'text-blocked',
      region: 'external',
      regions: [
        { name: 'internal', room: 'team/mail#1' },
        { name: 'external', room: 'team/mail#2', blockedMessageTypes: ['text'] },
      ],
    });
    try {
      const directory = (await agent.call('region_directory')).value;
      assert.deepEqual(directory.blockedMessageTypes, ['image']);
      assert.deepEqual(directory.regions[0].blockedMessageTypes, ['image']);
      assert.deepEqual(directory.regions[0].allowedMessageTypes, ['text', 'file']);
      assert.deepEqual(directory.regions[1].blockedMessageTypes, ['file', 'image']);
      assert.deepEqual(directory.regions[1].allowedMessageTypes, ['text']);

      await assert.rejects(
        agent.call('region_send', { region: 'external', message_type: 'file', message: 'file blocked in external' }),
        error => error.code === 'MESSAGE_TYPE_BLOCKED',
      );
      await assert.rejects(
        agent.call('region_send', { region: 'internal', message_type: 'file', message: 'file allowed but unsupported' }),
        error => error.code === 'MESSAGE_TYPE_UNSUPPORTED',
      );

      const requestsBefore = server.requests.length;
      await assert.rejects(textBlocked.call('region_join'), error => {
        assert.equal(error.code, 'MESSAGE_TYPE_BLOCKED');
        assert.match(error.message, /Message type "text" is blocked for network region "external"/);
        return true;
      });
      assert.equal(server.requests.length, requestsBefore, 'join is rejected before token resolution or network access');
      assert.equal(server.comments.get('team/mail#2').length, 0);
    } finally {
      await agent.dispose();
      await textBlocked.dispose();
    }
  });
});

test('a scoped inbox acknowledges one conversation and leaves other scopes queued', async () => {
  await withServer(async server => {
    const sender = await createAgent({
      server, id: 'agent-scope-sender', region: 'internal', regions: REGIONS, sessionId: 'session-a',
    });
    const receiver = await createAgent({
      server, id: 'agent-scope-receiver', region: 'external', regions: REGIONS, sessionId: 'session-b',
    });
    try {
      const sentA = await sender.call('region_send', { region: 'external', message: 'for conversation A', scope: 'conv-a' });
      await sender.call('region_send', { region: 'external', message: 'for conversation B', scope: 'conv-b' });
      assert.equal(sentA.value.scope, 'conv-a');
      assert.equal(sentA.value.status, 'posted');

      const onlyA = await receiver.call('region_inbox', { scope: 'conv-a' });
      assert.equal(onlyA.value.scanned, 2);
      assert.equal(onlyA.value.delivered, 1);
      assert.equal(onlyA.value.pending, 1);
      assert.equal(onlyA.value.messages[0].body, 'for conversation A');
      assert.equal(onlyA.value.messages[0].scope, 'conv-a');

      const onlyB = await receiver.call('region_inbox', { scope: 'conv-b' });
      assert.equal(onlyB.value.delivered, 1);
      assert.equal(onlyB.value.messages[0].body, 'for conversation B');

      const drained = await receiver.call('region_inbox');
      assert.equal(drained.value.delivered, 0);
    } finally {
      await sender.dispose();
      await receiver.dispose();
    }
  });
});

test('a message defaults to the sending Session label and a reply inherits it', async () => {
  await withServer(async server => {
    const sender = await createAgent({
      server, id: 'agent-session-a', region: 'internal', regions: REGIONS, sessionId: 'session-a',
    });
    const receiver = await createAgent({
      server, id: 'agent-session-b', region: 'external', regions: REGIONS, sessionId: 'session-b',
    });
    try {
      const senderDirectory = await sender.call('region_directory');
      const receiverDirectory = await receiver.call('region_directory');
      assert.match(senderDirectory.value.sessionScope, /^s-[0-9a-f]{10}$/);
      assert.notEqual(senderDirectory.value.sessionScope, receiverDirectory.value.sessionScope);

      const sent = await sender.call('region_send', { region: 'external', message: 'default scoped' });
      assert.equal(sent.value.scope, senderDirectory.value.sessionScope);

      const inbox = await receiver.call('region_inbox', { scope: sent.value.scope });
      assert.equal(inbox.value.delivered, 1);
      assert.equal(inbox.value.messages[0].scope, senderDirectory.value.sessionScope);

      const reply = await receiver.call('region_send', { reply_to: inbox.value.messages[0].id, message: 'reply keeps the label' });
      assert.equal(reply.value.scope, senderDirectory.value.sessionScope, 'a reply inherits the scope it answers');
      assert.notEqual(reply.value.scope, receiverDirectory.value.sessionScope);
    } finally {
      await sender.dispose();
      await receiver.dispose();
    }
  });
});

test('scope "*" sends agent-wide and a reply to an explicit agent-wide message stays agent-wide', async () => {
  await withServer(async server => {
    const sender = await createAgent({
      server, id: 'agent-wide-a', region: 'internal', regions: REGIONS, sessionId: 'session-wide-a',
    });
    const receiver = await createAgent({
      server, id: 'agent-wide-b', region: 'external', regions: REGIONS, sessionId: 'session-wide-b',
    });
    try {
      const sent = await sender.call('region_send', { region: 'external', message: 'agent-wide explicit', scope: '*' });
      assert.equal(sent.value.status, 'posted');
      assert.equal(sent.value.scope, '*');
      assert.equal('scope' in parseBridgeComment(server.comments.get('team/mail#2')[0].body).bridge, false);

      const received = await receiver.call('region_inbox', { scope: '*' });
      assert.equal(received.value.delivered, 1);
      assert.equal('scope' in received.value.messages[0], false);

      const reply = await receiver.call('region_send', {
        reply_to: received.value.messages[0].id,
        message: 'reply to agent-wide',
      });
      assert.equal(reply.value.scope, '*');
      assert.equal('scope' in parseBridgeComment(server.comments.get('team/mail#1')[0].body).bridge, false);

      const back = await sender.call('region_inbox', { scope: '*' });
      assert.equal(back.value.delivered, 1);
      assert.equal(back.value.messages[0].body, 'reply to agent-wide');
    } finally {
      await sender.dispose();
      await receiver.dispose();
    }
  });
});

test('a reply to a legacy message without a scope stays agent-wide', async () => {
  await withServer(async server => {
    const sender = await createAgent({
      server, id: 'agent-legacy-a', region: 'internal', regions: REGIONS, sessionId: 'session-legacy-a',
    });
    const receiver = await createAgent({
      server, id: 'agent-legacy-b', region: 'external', regions: REGIONS, sessionId: 'session-legacy-b',
    });
    try {
      const legacy = encodeBridgeMessage({
        identity: { id: 'agent-legacy-a', name: 'Legacy A', region: 'internal' },
        targetRegion: 'external',
        to: 'agent-legacy-b',
        body: 'legacy message without scope',
        id: 'legacy-message-id',
      });
      assert.equal('scope' in parseBridgeComment(legacy.raw).bridge, false);
      server.addComment('team/mail#2', legacy.raw);

      const received = await receiver.call('region_inbox', { scope: '*' });
      assert.equal(received.value.delivered, 1);
      assert.equal(received.value.messages[0].body, 'legacy message without scope');
      assert.equal('scope' in received.value.messages[0], false);

      const reply = await receiver.call('region_send', {
        reply_to: 'legacy-message-id',
        message: 'legacy reply remains agent-wide',
      });
      assert.equal(reply.value.scope, '*', 'a reply must not invent a Session label for a scope-less original');
      assert.equal('scope' in parseBridgeComment(server.comments.get('team/mail#1')[0].body).bridge, false);

      const back = await sender.call('region_inbox', { scope: '*' });
      assert.equal(back.value.delivered, 1);
      assert.equal(back.value.messages[0].body, 'legacy reply remains agent-wide');
    } finally {
      await sender.dispose();
      await receiver.dispose();
    }
  });
});

test('invalid scope labels are rejected before any network request', async () => {
  await withServer(async server => {
    const agent = await createAgent({ server, id: 'agent-scope-validation', region: 'internal', regions: REGIONS });
    try {
      const requestsBefore = server.requests.length;
      for (const call of [
        () => agent.call('region_inbox', { scope: 'bad scope!' }),
        () => agent.call('region_send', { region: 'external', message: 'bad scope', scope: 'bad scope!' }),
      ]) {
        await assert.rejects(call(), error => {
          assert.equal(error.code, 'INVALID_SCOPE');
          assert.match(error.message, /must be "\*" or 1-64 characters/);
          return true;
        });
      }
      assert.equal(server.requests.length, requestsBefore, 'scope validation happens before token lookup or network access');
    } finally {
      await agent.dispose();
    }
  });
});
