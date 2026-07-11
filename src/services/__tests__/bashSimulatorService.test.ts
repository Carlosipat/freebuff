import { describe, it, expect } from 'vitest';
import {
  isDangerousCommand,
} from '../bashSimulatorService';

describe('Bash Simulator (bashSimulatorService)', () => {
  describe('isDangerousCommand', () => {
    it('identifies rm as dangerous', () => {
      expect(isDangerousCommand('rm file.txt')).toBe(true);
      expect(isDangerousCommand('rm -rf /projects')).toBe(true);
    });

    it('identifies del as dangerous', () => {
      expect(isDangerousCommand('del file.txt')).toBe(true);
    });

    it('identifies rmdir as dangerous', () => {
      expect(isDangerousCommand('rmdir emptydir')).toBe(true);
    });

    it('identifies chmod as dangerous', () => {
      expect(isDangerousCommand('chmod 755 script.sh')).toBe(true);
    });

    it('does not flag safe commands', () => {
      expect(isDangerousCommand('ls -la /')).toBe(false);
      expect(isDangerousCommand('cat file.txt')).toBe(false);
      expect(isDangerousCommand('echo hello')).toBe(false);
      expect(isDangerousCommand('grep -i error log.txt')).toBe(false);
      expect(isDangerousCommand('pwd')).toBe(false);
    });

    it('handles empty input', () => {
      expect(isDangerousCommand('')).toBe(false);
      expect(isDangerousCommand('   ')).toBe(false);
    });
  });
});
