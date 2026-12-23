import type { PermissionCatalogue } from '@ab-ecosystem/sso';

import { expandPermissions } from '@/services/sso/client';

/** A small catalogue: LIST implies nothing; UPDATE and DELETE each imply LIST. */
const catalogue = {
  catalogue_version: 'v1',
  enforced: true,
  verbs: [
    { key: 'list', label: 'View' },
    { key: 'update', label: 'Edit' },
    { key: 'delete', label: 'Delete' },
  ],
  entitlement: [],
  groups: [
    {
      name: 'CRM',
      features: [
        {
          key: 'CRM.CONTACT',
          label: 'Contacts',
          entitled: true,
          scopable: true,
          inclusion: null,
          actions: [
            { key: 'CRM.CONTACT.LIST', verb: 'list', label: 'View', implies: [] },
            { key: 'CRM.CONTACT.UPDATE', verb: 'update', label: 'Edit', implies: ['CRM.CONTACT.LIST'] },
            { key: 'CRM.CONTACT.DELETE', verb: 'delete', label: 'Delete', implies: ['CRM.CONTACT.UPDATE'] },
          ],
        },
      ],
    },
  ],
} as unknown as PermissionCatalogue;

describe('expandPermissions', () => {
  it('expands implies transitively', () => {
    // DELETE implies UPDATE which implies LIST → all three come back.
    expect(expandPermissions(catalogue, ['CRM.CONTACT.DELETE'])).toEqual(['CRM.CONTACT.DELETE', 'CRM.CONTACT.LIST', 'CRM.CONTACT.UPDATE']);
  });

  it('keeps a single action with no implies as itself', () => {
    expect(expandPermissions(catalogue, ['CRM.CONTACT.LIST'])).toEqual(['CRM.CONTACT.LIST']);
  });

  it('dedupes across overlapping selections', () => {
    expect(expandPermissions(catalogue, ['CRM.CONTACT.UPDATE', 'CRM.CONTACT.LIST'])).toEqual(['CRM.CONTACT.LIST', 'CRM.CONTACT.UPDATE']);
  });

  it('passes through unknown keys and handles an absent catalogue', () => {
    expect(expandPermissions(undefined, ['X.Y.Z'])).toEqual(['X.Y.Z']);
    expect(expandPermissions(catalogue, [])).toEqual([]);
  });
});
