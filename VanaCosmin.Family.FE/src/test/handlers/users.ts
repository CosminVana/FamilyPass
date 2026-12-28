import { http, HttpResponse } from 'msw';

import type { UserPublicKeysResponse } from '~/store';

import { MOCK_BASE_URL } from '../__mocks__/constants';

let people: UserPublicKeysResponse[] = [];
let lookups: string[] = [];

export const setMockPeople = (next: UserPublicKeysResponse[]) => {
  people = next;
};

export const getMockLookups = () => lookups;

export const resetMockPeople = () => {
  people = [];
  lookups = [];
};

export const userHandlers = [
  http.get(`${MOCK_BASE_URL}/users/lookup`, ({ request }) => {
    const email = new URL(request.url).searchParams.get('email') ?? '';
    lookups.push(email);
    const person = people.find((p) => p.email?.toLowerCase() === email.trim().toLowerCase());
    return person ? HttpResponse.json(person) : new HttpResponse(null, { status: 404 });
  }),
  http.get(`${MOCK_BASE_URL}/users/:userId/keys`, ({ params }) => {
    const person = people.find((p) => p.userId === params.userId);
    return person ? HttpResponse.json(person) : new HttpResponse(null, { status: 404 });
  }),
];
