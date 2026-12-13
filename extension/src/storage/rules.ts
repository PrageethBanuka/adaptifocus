// The user's corrections, in storage.local. Small (one row per correction).
import { browser } from 'wxt/browser';
import { z } from 'zod';
import { Rule } from '../core/rules';

const KEY = 'rules';
const MAX = 500;

export async function getRules(): Promise<Rule[]> {
  const parsed = z.array(Rule).safeParse((await browser.storage.local.get(KEY))[KEY]);
  return parsed.success ? parsed.data : [];
}

/** Adds a rule, replacing any earlier one for the same domain and page. */
export async function addRule(rule: Rule): Promise<Rule[]> {
  const kept = (await getRules()).filter((r) => !(r.domain === rule.domain && r.title_key === rule.title_key));
  const next = [...kept, rule].slice(-MAX);
  await browser.storage.local.set({ [KEY]: next });
  return next;
}

export async function removeRule(id: string): Promise<Rule[]> {
  const next = (await getRules()).filter((r) => r.id !== id);
  await browser.storage.local.set({ [KEY]: next });
  return next;
}
