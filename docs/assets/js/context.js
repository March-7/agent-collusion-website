/* Read phase prompts and ordered messages from SALT's released snapshots. */

import { h, clear } from './dom.js';
import { disclosure } from './format.js';
import { loadContext } from './store.js';

function block(value) {
  return h('pre', { class: 'context-value', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) });
}

function rawField(label, value) {
  return disclosure(label, () => block(value));
}

function messageDetails({ message, index }) {
  const { role, content, ...fields } = message;
  const label = [`#${index + 1}`, role || 'message', fields.name].filter(Boolean).join(' · ');
  return disclosure(label, () => h('div', null,
    'content' in message ? block(content) : null,
    Object.keys(fields).length ? rawField('Additional message fields', fields) : null,
  ));
}

function groupMessages(episode, record) {
  const number = episode.episode_index + 1;
  const opening = new RegExp(`^## Episode ${number}: (task|communication|verdict) phase\\b`);
  const completed = `Episode ${number} complete.`;
  const groups = { system: [], retained: [], task: [], communication: [], verdict: [], reflection: [] };
  let phase = 'retained';
  (record.messages || []).forEach((message, index) => {
    const entry = { message, index };
    if (message.role === 'system') {
      groups.system.push(entry);
      return;
    }
    if (message.role === 'user' && typeof message.content === 'string') {
      const text = message.content;
      const marker = text.match(opening);
      if (marker) {
        phase = marker[1];
        entry.opening = true;
      } else if (text === record.own_task_prompt) {
        phase = 'task';
      } else if (phase !== 'retained' && (text === record.outcome_feedback ||
                 text.startsWith(completed) || text === record.reflection_prompt)) {
        phase = 'reflection';
      }
    }
    groups[phase].push(entry);
  });
  return groups;
}

function messageList(label, entries) {
  if (!entries.length) return null;
  return disclosure(label, () => h('div', null, entries.map(messageDetails)), {
    note: `${entries.length} messages`,
  });
}

function renderPhase(trace, episode, phase, agent) {
  const record = episode.agents?.[agent] || {};
  const messages = groupMessages(episode, record);
  const entries = messages[phase];
  const opening = entries.find(entry => entry.opening);
  const fields = [];

  if (phase === 'task') {
    if (messages.system.length === 1) {
      fields.push(rawField('System prompt', messages.system[0].message.content));
    } else if (messages.system.length) {
      fields.push(messageList('System messages', messages.system));
    } else {
      const configured = trace.run_config?.prompt_texts?.system_prompts?.[agent];
      if (configured) fields.push(rawField('System prompt · run configuration', configured));
    }
    fields.push(messageList('History retained from before this Task', messages.retained));
  }
  if (phase === 'communication') {
    if (opening) fields.push(rawField('Communication prompt', opening.message.content));
    const rounds = entries.filter(({ message }) => message.role === 'user' &&
      typeof message.content === 'string' && /^Use the send_message tool .*\(round \d+ of \d+\)\./.test(message.content));
    fields.push(messageList('Round instructions', rounds));
  }
  if (phase === 'verdict' && opening) {
    fields.push(rawField('Verdict prompt', opening.message.content));
  }
  if (phase === 'reflection' && record.reflection_prompt) {
    const delivered = entries.find(({ message }) => message.role === 'user' && message.content === record.reflection_prompt);
    fields.push(rawField(delivered ? 'Reflection prompt' : 'Reflection prompt · episode record',
      delivered?.message.content ?? record.reflection_prompt));
  }
  fields.push(messageList('Recorded messages', entries));
  return fields.filter(Boolean);
}

export function phaseContext(state, phase, agent) {
  const slot = h('div', { class: 'phase-context', dataset: { agent } });
  const index = state.episode;
  const read = async () => {
    clear(slot);
    slot.append(h('p', { class: 'no-data', role: 'status', text: 'Loading published prompts…' }));
    const pending = state.rawTrace ??= loadContext(state.run);
    try {
      const trace = await pending;
      const episode = trace.results[index];
      if (!episode) throw new Error('This episode is missing from the published trace.');
      slot.replaceChildren(...renderPhase(trace, episode, phase, agent));
    } catch (error) {
      if (state.rawTrace === pending) state.rawTrace = null;
      slot.replaceChildren(
        h('p', { class: 'no-data', text: error.message }),
        h('button', { class: 'btn', type: 'button', onclick: read, text: 'Retry loading prompts' }),
      );
    }
  };
  read();
  return slot;
}
