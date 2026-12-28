import { http, HttpResponse } from 'msw';

import type { CreateFolderInput, FolderResponse, UpdateFolderInput } from '~/store';

import { MOCK_BASE_URL } from '../__mocks__/constants';
import { getMockItems, setMockItems } from './items';

let folders: FolderResponse[] = [];
const FIRST_ROW_VERSION = 500;
let versionCounter = FIRST_ROW_VERSION;

const nextRowVersion = () => btoa(String(++versionCounter).padStart(8, '0'));

export const setMockFolders = (next: FolderResponse[]) => {
  folders = next;
};

export const getMockFolders = () => folders;

export const resetMockFolders = () => {
  folders = [];
  versionCounter = FIRST_ROW_VERSION;
};

const noAuthKey = (request: Request) => !request.headers.get('X-Auth-Key');

const badRequest = (key: string) =>
  HttpResponse.json({ isValid: false, errors: { [key]: ['Refused.'] } }, { status: 400 });

const pathToRoot = (folderId: string) => {
  const path: string[] = [];
  let current: string | null = folderId;
  while (current && !path.includes(current)) {
    path.push(current);
    current = folders.find((f) => f.id === current)?.parentFolderId ?? null;
  }
  return path;
};

export const folderHandlers = [
  http.get(`${MOCK_BASE_URL}/vaults/:vaultId/folders`, ({ params }) =>
    HttpResponse.json(folders.filter((f) => f.vaultId === params.vaultId)),
  ),
  http.post<{ vaultId: string }, Omit<CreateFolderInput, 'vaultId'>>(
    `${MOCK_BASE_URL}/vaults/:vaultId/folders`,
    async ({ params, request }) => {
      if (noAuthKey(request)) return new HttpResponse(null, { status: 403 });
      const body = await request.json();
      if (folders.some((f) => f.id === body.id)) {
        return HttpResponse.json(
          { isValid: false, errors: { Conflict: ['Taken.'] } },
          { status: 409 },
        );
      }
      if (
        body.parentFolderId &&
        !folders.some((f) => f.id === body.parentFolderId && f.vaultId === params.vaultId)
      ) {
        return badRequest('ParentFolderId');
      }

      const created: FolderResponse = {
        id: body.id,
        vaultId: params.vaultId,
        parentFolderId: body.parentFolderId,
        encryptedName: body.encryptedName,
        keyVersion: body.keyVersion,
        rowVersion: nextRowVersion(),
      };
      folders = [...folders, created];
      return HttpResponse.json(created, { status: 201 });
    },
  ),
  http.put<{ vaultId: string; id: string }, Omit<UpdateFolderInput, 'vaultId' | 'id'>>(
    `${MOCK_BASE_URL}/vaults/:vaultId/folders/:id`,
    async ({ params, request }) => {
      if (noAuthKey(request)) return new HttpResponse(null, { status: 403 });
      const current = folders.find((f) => f.id === params.id && f.vaultId === params.vaultId);
      if (!current) return new HttpResponse(null, { status: 404 });

      const body = await request.json();
      if (body.rowVersion !== current.rowVersion) {
        return HttpResponse.json(
          { isValid: false, errors: { Conflict: ['Changed.'] }, result: current },
          { status: 409 },
        );
      }
      const parent = body.parentFolderId;
      if (parent && !folders.some((f) => f.id === parent && f.vaultId === params.vaultId))
        return badRequest('ParentFolderId');
      if (parent && pathToRoot(parent).includes(current.id)) return badRequest('ParentFolderId');

      const updated: FolderResponse = {
        ...current,
        parentFolderId: parent,
        encryptedName: body.encryptedName,
        keyVersion: body.keyVersion,
        rowVersion: nextRowVersion(),
      };
      folders = folders.map((f) => (f.id === updated.id ? updated : f));
      return HttpResponse.json(updated);
    },
  ),
  http.delete(`${MOCK_BASE_URL}/vaults/:vaultId/folders/:id`, ({ params, request }) => {
    if (noAuthKey(request)) return new HttpResponse(null, { status: 403 });
    const folder = folders.find((f) => f.id === params.id && f.vaultId === params.vaultId);
    if (!folder) return new HttpResponse(null, { status: 404 });

    const parent = folder.parentFolderId;
    folders = folders
      .filter((f) => f.id !== folder.id)
      .map((f) => (f.parentFolderId === folder.id ? { ...f, parentFolderId: parent } : f));
    setMockItems(
      getMockItems().map((i) => (i.folderId === folder.id ? { ...i, folderId: parent } : i)),
    );
    return new HttpResponse(null, { status: 204 });
  }),
];
