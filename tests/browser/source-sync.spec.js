import { expect, test } from '@playwright/test';
import { prepare, gotoWorkbench } from './support/workbench.js';

test('source diff explains same-count text replacements', async ({ page }) => {
  const pageErrors = await prepare(page);
  await page.goto('/tests/source-diff-core.html');
  await expect(page.locator('body')).toHaveAttribute('data-test-status', 'pass');
  await expect(page.getByText('ALL PASS')).toBeVisible();

  await page.goto('/tests/source-diff-ui.html');
  await expect(page.locator('body')).toHaveAttribute('data-test-status', 'pass');
  await expect(page.getByText('內容 8,645 → 8,645 字（字數相同）')).toBeVisible();
  await page.getByText('查看變更片段').click();
  await expect(page.getByText('字數相同，但文字內容不同。')).toBeVisible();
  await expect(page.getByText(/答案在舊信裡/)).toBeVisible();
  await expect(page.getByText(/答案在新信裡/)).toBeVisible();
  await expect(page.locator('.source-diff-before .source-diff-change')).toHaveText('舊');
  await expect(page.locator('.source-diff-after .source-diff-change')).toHaveText('新');
  expect(pageErrors).toEqual([]);
});

// Sync, relink and manual source edits all ask this one function (src/core/app.js) whether a
// change reaches text the writer has already confirmed; it used to be copied into each of them.
test('the confirmed-range check sees changes inside confirmed blocks only', async ({ page }) => {
  const pageErrors = await prepare(page);
  await gotoWorkbench(page);
  const results = await page.evaluate(() => {
    const chapter = { draft: '第一段。\n第二段。\n\n第三段。', confirmedBlockCount: 2 };
    return {
      nothingConfirmed: confirmedRangeChanged({ ...chapter, confirmedBlockCount: 0 }, '全部改寫。'),
      sameText: confirmedRangeChanged(chapter, chapter.draft),
      afterConfirmed: confirmedRangeChanged(chapter, '第一段。\n第二段。\n\n第三段改寫。'),
      insideConfirmed: confirmedRangeChanged(chapter, '第一段改寫。\n第二段。\n\n第三段。'),
      sceneBreakMoved: confirmedRangeChanged(chapter, '第一段。\n\n第二段。\n\n第三段。'),
      sceneBreakAtEdgeRemoved: confirmedRangeChanged(chapter, '第一段。\n第二段。\n第三段。'),
      shortened: confirmedRangeChanged(chapter, '第一段。'),
      copies: ['blockSignature', 'confirmedRangeChanged'].map(name => typeof window[name])
    };
  });
  expect(results).toEqual({
    nothingConfirmed: false,
    sameText: false,
    afterConfirmed: false,
    insideConfirmed: true,
    sceneBreakMoved: true,
    sceneBreakAtEdgeRemoved: true,
    shortened: true,
    copies: ['function', 'function']
  });
  expect(pageErrors).toEqual([]);
});

// Import and source sync read a Google Doc through the one parser in google-docs.js
// (StoryFlowIntegrations.parseGoogleDocumentTabs). Sync compares what it parses with what
// import stored, so this pins the parser's output: chapter split at the repeated heading
// level, inline styles, image placeholders, blank-line scene breaks, nested tabs, and the
// tab index and warnings that sync's former copy had dropped or worded differently.
test('one Google Docs parser turns a document into the chapters import and sync both use', async ({ page }) => {
  const pageErrors = await prepare(page);
  await gotoWorkbench(page);
  const parsed = await page.evaluate(() => {
    const paragraph = (style, ...elements) => ({ paragraph: { paragraphStyle: { namedStyleType: style }, elements } });
    const text = (content, textStyle = {}) => ({ textRun: { content, textStyle } });
    const doc = {
      tabs: [{
        tabProperties: { tabId: 'tab-a', title: '本文', index: 0 },
        documentTab: {
          inlineObjects: { 'img-1': { inlineObjectProperties: { embeddedObject: { title: '海' } } } },
          body: { content: [
            paragraph('HEADING_1', text('書名\n')),
            paragraph('HEADING_2', text('第一章\n')),
            paragraph('NORMAL_TEXT', text('他說'), text('不', { bold: true }), text('要', { italic: true }), text('走', { bold: true, italic: true }), text('。\n')),
            paragraph('NORMAL_TEXT', text('\n')),
            paragraph('NORMAL_TEXT', text('刪去', { strikethrough: true }), text('連結', { link: { url: 'https://example.com/' } }), text('`符號`\n')),
            paragraph('HEADING_2', text('第二章\n')),
            paragraph('NORMAL_TEXT', { inlineObjectElement: { inlineObjectId: 'img-1' } }, text('\n'))
          ] }
        },
        childTabs: [{
          tabProperties: { tabId: 'tab-b', title: '番外', index: 0 },
          documentTab: { body: { content: [paragraph('NORMAL_TEXT', text('沒有標題的分頁。\n'))] } }
        }]
      }]
    };
    return StoryFlowIntegrations.parseGoogleDocumentTabs(doc);
  });
  expect(parsed).toEqual([
    {
      id: 'tab-a', title: '本文', index: 0, depth: 0,
      chapters: [
        { title: '第一章', draft: '他說**不***要****走***。\n\n~~刪去~~[連結](https://example.com/)\\`符號\\`', headingOrdinal: 0, headingStyle: 'HEADING_2' },
        { title: '第二章', draft: '![海](storyflow-google-image:img-1)', headingOrdinal: 1, headingStyle: 'HEADING_2' }
      ],
      warnings: ['原稿含有 Google Docs 內嵌圖片；目前會先保留圖片位置，圖片檔下載會在後續版本接上。']
    },
    {
      id: 'tab-b', title: '番外', index: 0, depth: 1,
      chapters: [{ title: '番外', draft: '沒有標題的分頁。', headingOrdinal: null }],
      warnings: []
    }
  ]);
  expect(pageErrors).toEqual([]);
});

test('source sync offers a one-time undo for the active project', async ({ page }) => {
  const pageErrors = await prepare(page);
  await page.goto('/tests/source-sync-history-core.html');
  await expect(page.locator('body')).toHaveAttribute('data-test-status', 'pass');
  await expect(page.getByText('ALL PASS')).toBeVisible();

  await gotoWorkbench(page);
  await page.evaluate(() => {
    StoryFlowProjects.createProject({ title: '更新後作品' }, { quiet: true });
    state.projectSource = { type: 'google', docName: '測試 Google Docs' };
    const before = structuredClone(state);
    before.projectTitle = '更新前作品';
    state.projectTitle = '更新後作品';
    StoryFlowSourceSyncHistory.commit(StoryFlowSourceSyncHistory.stage(before, {
      projectId: StoryFlowProjects.activeId(),
      changes: [{ incoming: { title: '第一章' } }]
    }), { artifactPath: 'StoryFlow-test/Recovery/workspace.before-source-sync-test.json' });
    renderAll();
  });
  const undo = page.getByRole('button', { name: '復原上次來源更新', exact: true });
  await expect(undo).toBeVisible();
  await expect(page.getByText(/已建立 Recovery 安全副本/)).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await undo.click();
  await expect(page.locator('#projectTitle')).toHaveValue('更新前作品');
  await expect(undo).not.toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('project source controller compares, applies, preserves manual articles, and undoes', async ({ page }) => {
  const pageErrors = await prepare(page);
  await page.route('https://docs.googleapis.com/v1/documents/doc-1?includeTabsContent=true', route => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      title: '測試來源文件',
      tabs: [{
        tabProperties: { tabId: 'tab-1', title: '本文', index: 0 },
        documentTab: {
          body: {
            content: [
              { paragraph: { paragraphStyle: { namedStyleType: 'HEADING_1' }, elements: [{ textRun: { content: '第一章\n', textStyle: {} } }] } },
              { paragraph: { paragraphStyle: { namedStyleType: 'NORMAL_TEXT' }, elements: [{ textRun: { content: '新貓\n', textStyle: {} } }] } },
              { paragraph: { paragraphStyle: { namedStyleType: 'HEADING_1' }, elements: [{ textRun: { content: '第二章\n', textStyle: {} } }] } },
              { paragraph: { paragraphStyle: { namedStyleType: 'NORMAL_TEXT' }, elements: [{ textRun: { content: '新增段落\n', textStyle: {} } }] } }
            ]
          },
          inlineObjects: {}
        }
      }]
    })
  }));
  await gotoWorkbench(page);

  await page.evaluate(() => {
    StoryFlowIntegrations.hasGoogleToken = () => true;
    StoryFlowIntegrations.restoreGoogleAccess = async () => true;
    sessionStorage.setItem('storyflow.google.access-token.v1', 'test-token');

    const linkedId = crypto.randomUUID();
    const manualId = crypto.randomUUID();
    state = {
      ...state,
      projectTitle: '來源同步整合測試',
      projectSource: { type: 'google', docId: 'doc-1', docName: '測試來源文件' },
      sourceScopes: [{
        docId: 'doc-1', docName: '測試來源文件',
        docUrl: 'https://docs.google.com/document/d/doc-1/edit',
        tabId: 'tab-1', tabTitle: '本文'
      }],
      chapters: [
        {
          id: linkedId, title: '第一章', draft: '舊狗', confirmedBlockCount: 0, parts: [],
          source: {
            id: 'doc-1', name: '測試來源文件',
            url: 'https://docs.google.com/document/d/doc-1/edit',
            tabId: 'tab-1', tabTitle: '本文', headingOrdinal: 0, headingTitle: '第一章'
          }
        },
        { id: manualId, title: '手動番外', draft: '手動保留內容', confirmedBlockCount: 0, parts: [], source: null }
      ],
      activeChapterId: linkedId
    };
    renderAll();
    StoryFlowProjectSourceSync.syncUi();
  });

  await page.getByRole('button', { name: '更新作品來源', exact: true }).click();
  const dialog = page.locator('#projectSourceDiffDialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('1 個缺少章節');
  await expect(dialog).toContainText('1 個內容更新');
  await expect(dialog).toContainText('1 篇手動文章保留');
  await expect(dialog).toContainText('內容 2 → 2 字（字數相同）');

  await dialog.getByRole('button', { name: '套用所選 2 項變更', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect.poll(() => page.evaluate(() => state.chapters.map(chapter => ({
    title: chapter.title,
    draft: chapter.draft,
    sourceId: chapter.source?.id || null
  })))).toEqual([
    { title: '第一章', draft: '新貓', sourceId: 'doc-1' },
    { title: '第二章', draft: '新增段落', sourceId: 'doc-1' },
    { title: '手動番外', draft: '手動保留內容', sourceId: null }
  ]);

  const undo = page.getByRole('button', { name: '復原上次來源更新', exact: true });
  await expect(undo).toBeVisible();
  page.once('dialog', confirmation => confirmation.accept());
  await undo.click();
  await expect.poll(() => page.evaluate(() => state.chapters.map(chapter => ({
    title: chapter.title,
    draft: chapter.draft,
    sourceId: chapter.source?.id || null
  })))).toEqual([
    { title: '第一章', draft: '舊狗', sourceId: 'doc-1' },
    { title: '手動番外', draft: '手動保留內容', sourceId: null }
  ]);
  await expect(undo).not.toBeVisible();
  expect(pageErrors).toEqual([]);
});
