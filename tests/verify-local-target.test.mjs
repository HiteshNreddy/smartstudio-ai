import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateDockerPortBindings } from '../scripts/verify-local-target.mjs';

describe('verify-local-target: Docker Port Binding Validation Tests', () => {
  describe('Accepted Configurations', () => {
    it('accepts exactly one IPv4 loopback binding: 127.0.0.1:54322', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '127.0.0.1', HostPort: '54322' },
        ],
      };
      assert.equal(validateDockerPortBindings(ports), true);
    });

    it('accepts dual IPv4 and IPv6 loopback bindings: 127.0.0.1:54322 and ::1:54322 (order 1)', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '127.0.0.1', HostPort: '54322' },
          { HostIp: '::1', HostPort: '54322' },
        ],
      };
      assert.equal(validateDockerPortBindings(ports), true);
    });

    it('accepts dual IPv4 and IPv6 loopback bindings in reverse order (::1 first, 127.0.0.1 second)', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '::1', HostPort: '54322' },
          { HostIp: '127.0.0.1', HostPort: '54322' },
        ],
      };
      assert.equal(validateDockerPortBindings(ports), true);
    });

    it('ignores ports with empty or null bindings for other unmapped ports', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '127.0.0.1', HostPort: '54322' },
          { HostIp: '::1', HostPort: '54322' },
        ],
        '80/tcp': null,
        '443/tcp': [],
      };
      assert.equal(validateDockerPortBindings(ports), true);
    });
  });

  describe('Rejected Configurations - Non-loopback HostIp', () => {
    it('rejects binding to all IPv4 interfaces: 0.0.0.0:54322', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '0.0.0.0', HostPort: '54322' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Non-loopback or unsafe HostIp '0\.0\.0\.0'/
      );
    });

    it('rejects binding to all IPv6 interfaces: [::]:54322', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '127.0.0.1', HostPort: '54322' },
          { HostIp: '::', HostPort: '54322' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Non-loopback or unsafe HostIp '::'/
      );
    });

    it('rejects empty string HostIp', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '', HostPort: '54322' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Binding has empty or missing HostIp/
      );
    });

    it('rejects whitespace-only HostIp', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '   ', HostPort: '54322' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Binding has empty or missing HostIp/
      );
    });

    it('rejects missing HostIp property', () => {
      const ports = {
        '5432/tcp': [
          { HostPort: '54322' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Binding has empty or missing HostIp/
      );
    });

    it('rejects public/LAN IP address (e.g. 192.168.1.100)', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '192.168.1.100', HostPort: '54322' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Non-loopback or unsafe HostIp '192\.168\.1\.100'/
      );
    });
  });

  describe('Rejected Configurations - Duplicate Bindings', () => {
    it('rejects duplicate 127.0.0.1 bindings', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '127.0.0.1', HostPort: '54322' },
          { HostIp: '127.0.0.1', HostPort: '54322' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Duplicate binding detected for HostIp '127\.0\.0\.1'/
      );
    });

    it('rejects duplicate ::1 bindings', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '::1', HostPort: '54322' },
          { HostIp: '::1', HostPort: '54322' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Duplicate binding detected for HostIp '::1'/
      );
    });
  });

  describe('Rejected Configurations - Unexpected Host Ports', () => {
    it('rejects unexpected host port (e.g. default PostgreSQL 5432 instead of 54322)', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '127.0.0.1', HostPort: '5432' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Unexpected host port '5432'/
      );
    });

    it('rejects unexpected host port on IPv6 binding', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '127.0.0.1', HostPort: '54322' },
          { HostIp: '::1', HostPort: '54323' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Unexpected host port '54323'/
      );
    });
  });

  describe('Rejected Configurations - Binding Count and Missing IPv4', () => {
    it('rejects zero bindings for 5432/tcp', () => {
      const ports = {
        '5432/tcp': [],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Expected exactly 1 or 2 port bindings for '5432\/tcp', received 0/
      );
    });

    it('rejects missing 5432/tcp entry', () => {
      const ports = {};
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Expected exactly 1 or 2 port bindings for '5432\/tcp', received 0/
      );
    });

    it('rejects 3 or more bindings', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '127.0.0.1', HostPort: '54322' },
          { HostIp: '::1', HostPort: '54322' },
          { HostIp: '127.0.0.2', HostPort: '54322' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Expected exactly 1 or 2 port bindings for '5432\/tcp', received 3/
      );
    });

    it('rejects exactly one binding if it is IPv6-only (missing mandatory IPv4 127.0.0.1)', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '::1', HostPort: '54322' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Bindings must include IPv4 loopback '127\.0\.0\.1'/
      );
    });
  });

  describe('Rejected Configurations - Unexpected Exposed Ports', () => {
    it('rejects unexpected mapped exposed port (e.g. 5433/tcp)', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '127.0.0.1', HostPort: '54322' },
        ],
        '5433/tcp': [
          { HostIp: '127.0.0.1', HostPort: '54333' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Unexpected port mapping found on '5433\/tcp'/
      );
    });

    it('rejects unexpected exposed SSH/HTTP ports (e.g. 22/tcp)', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '127.0.0.1', HostPort: '54322' },
          { HostIp: '::1', HostPort: '54322' },
        ],
        '22/tcp': [
          { HostIp: '0.0.0.0', HostPort: '2222' },
        ],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Unexpected port mapping found on '22\/tcp'/
      );
    });

    it('rejects malformed string unexpected port mapping', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '127.0.0.1', HostPort: '54322' },
        ],
        '8080/tcp': 'malformed-string-binding',
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Unexpected port mapping found on '8080\/tcp'/
      );
    });

    it('rejects malformed object unexpected port mapping', () => {
      const ports = {
        '5432/tcp': [
          { HostIp: '127.0.0.1', HostPort: '54322' },
        ],
        '8080/tcp': { HostIp: '127.0.0.1', HostPort: '8080' },
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Unexpected port mapping found on '8080\/tcp'/
      );
    });

    it('rejects malformed number or boolean unexpected port mapping', () => {
      const portsNum = {
        '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '54322' }],
        '9000/tcp': 9000,
      };
      assert.throws(
        () => validateDockerPortBindings(portsNum),
        /Unexpected port mapping found on '9000\/tcp'/
      );

      const portsBool = {
        '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '54322' }],
        '9000/tcp': true,
      };
      assert.throws(
        () => validateDockerPortBindings(portsBool),
        /Unexpected port mapping found on '9000\/tcp'/
      );
    });
  });

  describe('Rejected Configurations - Invalid Object Shapes', () => {
    it('rejects null or non-object Ports input', () => {
      assert.throws(
        () => validateDockerPortBindings(null),
        /Invalid or missing Docker NetworkSettings\.Ports object/
      );
      assert.throws(
        () => validateDockerPortBindings(undefined),
        /Invalid or missing Docker NetworkSettings\.Ports object/
      );
      assert.throws(
        () => validateDockerPortBindings('invalid'),
        /Invalid or missing Docker NetworkSettings\.Ports object/
      );
    });

    it('rejects non-object binding elements', () => {
      const ports = {
        '5432/tcp': ['not-an-object'],
      };
      assert.throws(
        () => validateDockerPortBindings(ports),
        /Invalid binding structure/
      );
    });
  });
});
