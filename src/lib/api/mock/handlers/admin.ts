import { INQUIRY_STATUSES, LISTING_STATUSES, LISTING_TYPES, PROPERTY_TYPES } from "@/lib/domain/types";

import { compareIso, toSummary } from "../present";
import { conflict, notFound, ok } from "../http";
import { parseRole } from "../validate";
import type { Handler } from "./context";

const CITY_LIMIT = 10;

function tally<K extends string, T>(keys: readonly K[], rows: readonly T[], key: (row: T) => K): Record<K, number> {
  const counts = Object.fromEntries(keys.map((name) => [name, 0])) as Record<K, number>;
  for (const row of rows) counts[key(row)] += 1;
  return counts;
}

export const adminStats: Handler = ({ store }) => {
  return ok({
    userCount: store.users.length,
    listingCount: store.properties.length,
    pendingCount: store.properties.filter((property) => property.status === "pending").length,
    publishedCount: store.properties.filter((property) => property.status === "published").length,
    inquiryCount: store.inquiries.length,
    newInquiryCount: store.inquiries.filter((inquiry) => inquiry.status === "new").length,
  });
};

export const adminInsights: Handler = ({ store }) => {
  const cities = new Map<string, number>();
  for (const property of store.properties) cities.set(property.city, (cities.get(property.city) ?? 0) + 1);
  return ok({
    listingsByStatus: tally(LISTING_STATUSES, store.properties, (property) => property.status),
    listingsByType: tally(PROPERTY_TYPES, store.properties, (property) => property.propertyType),
    listingsByOffer: tally(LISTING_TYPES, store.properties, (property) => property.listingType),
    listingsByCity: [...cities.entries()]
      .map(([city, count]) => ({ city, count }))
      .sort((left, right) => right.count - left.count || left.city.localeCompare(right.city))
      .slice(0, CITY_LIMIT),
    inquiriesByStatus: tally(INQUIRY_STATUSES, store.inquiries, (inquiry) => inquiry.status),
  });
};

export const publishedListings: Handler = ({ store }) => {
  const rows = store.properties
    .filter((property) => property.status === "published")
    .sort(
      (left, right) =>
        Number(right.featured) - Number(left.featured) ||
        compareIso(left.publishedAt, right.publishedAt, "desc") ||
        (left.slug < right.slug ? -1 : left.slug > right.slug ? 1 : 0),
    );
  return ok(rows.map((property) => toSummary(store, property)));
};

export const moderationQueue: Handler = ({ store }) => {
  const rows = store.properties
    .filter((property) => property.status === "pending")
    .sort((left, right) => compareIso(left.createdAt, right.createdAt, "asc"));
  return ok(rows.map((property) => toSummary(store, property)));
};

export const directory: Handler = ({ store }) => {
  const rows = [...store.users].sort((left, right) => compareIso(left.createdAt, right.createdAt, "asc"));
  return ok(
    rows.map((user) => ({
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      phone: user.phone,
      agency: user.agency,
      createdAt: user.createdAt,
    })),
  );
};

export const setRole: Handler = ({ store, params, json }) => {
  const role = parseRole(json);
  const user = store.users.find((row) => row.id === params.id);
  if (!user) notFound("That user was not found.");
  if (user.role === "admin" && role !== "admin") {
    const others = store.users.filter((row) => row.role === "admin" && row.id !== user.id).length;
    if (others === 0) conflict("The last admin cannot be removed.");
  }
  user.role = role;
  user.updatedAt = new Date().toISOString();
  return ok({ id: user.id, role: user.role });
};
