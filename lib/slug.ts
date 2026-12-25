const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Which column a URL segment refers to: old links carry the ID, new ones the slug. */
export const keyColumn = (value: string) => (UUID.test(value) ? 'id' : 'slug');

export const urlKey = (item: { id: string; slug?: string | null }) => item.slug || item.id;
