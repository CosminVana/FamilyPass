import { http, HttpResponse } from 'msw';

import type { FamilyResponse } from '~/store';

import { MOCK_BASE_URL } from '../__mocks__/constants';

let families: FamilyResponse[] = [];

export const setMockFamilies = (next: FamilyResponse[]) => {
  families = next;
};

export const getMockFamilies = () => families;

export const resetMockFamilies = () => {
  families = [];
};

export const familyHandlers = [
  http.get(`${MOCK_BASE_URL}/families`, () => HttpResponse.json(families)),
  http.get(`${MOCK_BASE_URL}/families/invitations`, () => HttpResponse.json([])),
  http.get(`${MOCK_BASE_URL}/families/invitations/sent`, () => HttpResponse.json([])),
  http.get(`${MOCK_BASE_URL}/families/:familyId`, ({ params }) => {
    const family = families.find((f) => f.id === params.familyId);
    return family ? HttpResponse.json(family) : new HttpResponse(null, { status: 404 });
  }),
  http.post(`${MOCK_BASE_URL}/families`, async ({ request }) => {
    const { name } = (await request.json()) as { name: string };
    const family: FamilyResponse = {
      id: crypto.randomUUID(),
      name: name.trim(),
      memberCount: 1,
      myRole: 'Owner',
      createdAt: new Date().toISOString(),
      rowVersion: 'AAAAAAAAB9E=',
    };
    families = [...families, family];
    return HttpResponse.json(family, { status: 201 });
  }),
];
