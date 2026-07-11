/**
 * keys.ts — Centralized key creation
 *
 * All KV keys must be created through this module.
 * Format: retrai:{entity}:{uid}:{id}
 */

import { getUid } from './authService';

function _uid(uid?: string): string {
  return uid || getUid() || 'guest';
}

export const Keys = {
  chatIndex: (uid?: string) => 'retrai:chat:index:' + _uid(uid),

  chatMessages: (uid: string | undefined, sessionId: string) => {
    if (!sessionId) throw new Error('sessionId is required for chatMessages key');
    return 'retrai:chat:' + _uid(uid) + ':' + sessionId;
  },

  artifactIndex: (uid?: string) => 'retrai:artifact:index:' + _uid(uid),

  artifactMeta: (uid: string | undefined, artifactId: string) => {
    if (!artifactId) throw new Error('artifactId is required for artifactMeta key');
    return 'retrai:artifact:' + _uid(uid) + ':' + artifactId;
  },

  artifactPath: (artifactId: string, filename: string) => {
    if (!artifactId) throw new Error('artifactId is required for artifactPath');
    if (!filename) throw new Error('filename is required for artifactPath');
    return 'artifacts/' + artifactId + '/' + filename;
  },

  migrationFlag: (uid?: string) => 'retrai:migrated:' + _uid(uid),

  settingsKey: (uid: string | undefined, name: string) => {
    return 'retrai:settings:' + _uid(uid) + ':' + name;
  },

  profileInfoKey: (uid: string | undefined) => {
    return 'retrai:user_profile_info:' + _uid(uid);
  },

  projectSessions: (projectId: string) => {
    return 'retrai:project:sessions:' + projectId;
  },

  projectFiles: (uid: string | undefined, projectId: string) => {
    return `projects/${_uid(uid)}/${projectId}/files`;
  },
};
