import { Injectable } from '@nestjs/common';

import { conflict, notFound } from '../common/api.exception.js';
import {
  INQUIRY_STATUSES,
  LISTING_STATUSES,
  LISTING_TYPES,
  PROPERTY_TYPES,
  type AdminInsights,
  type AdminStats,
  type DirectoryUser,
  type PropertySummary,
  type Role,
} from '../common/contracts.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toSummary, type SummaryRow } from '../properties/present.js';

const summaryInclude = {
  images: { orderBy: { position: 'asc' as const }, take: 1 },
} as const;

const CITY_LIMIT = 10;

function tally<K extends string>(keys: readonly K[], rows: [K, number][]): Record<K, number> {
  const counts = Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
  for (const [key, count] of rows) counts[key] = count;
  return counts;
}

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async stats(): Promise<AdminStats> {
    const [userCount, listingCount, pendingCount, publishedCount, inquiryCount, newInquiryCount] =
      await Promise.all([
        this.prisma.user.count(),
        this.prisma.property.count(),
        this.prisma.property.count({ where: { status: 'pending' } }),
        this.prisma.property.count({ where: { status: 'published' } }),
        this.prisma.inquiry.count(),
        this.prisma.inquiry.count({ where: { status: 'new' } }),
      ]);
    return { userCount, listingCount, pendingCount, publishedCount, inquiryCount, newInquiryCount };
  }

  async insights(): Promise<AdminInsights> {
    const [byStatus, byType, byOffer, byCity, byInquiry] = await Promise.all([
      this.prisma.property.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.property.groupBy({ by: ['propertyType'], _count: { _all: true } }),
      this.prisma.property.groupBy({ by: ['listingType'], _count: { _all: true } }),
      this.prisma.property.groupBy({ by: ['city'], _count: { _all: true } }),
      this.prisma.inquiry.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    return {
      listingsByStatus: tally(LISTING_STATUSES, byStatus.map((row) => [row.status, row._count._all])),
      listingsByType: tally(PROPERTY_TYPES, byType.map((row) => [row.propertyType, row._count._all])),
      listingsByOffer: tally(LISTING_TYPES, byOffer.map((row) => [row.listingType, row._count._all])),
      listingsByCity: byCity
        .map((row) => ({ city: row.city, count: row._count._all }))
        .sort((left, right) => right.count - left.count || left.city.localeCompare(right.city))
        .slice(0, CITY_LIMIT),
      inquiriesByStatus: tally(INQUIRY_STATUSES, byInquiry.map((row) => [row.status, row._count._all])),
    };
  }

  async published(): Promise<PropertySummary[]> {
    const rows = await this.prisma.property.findMany({
      where: { status: 'published' },
      include: summaryInclude,
    });
    const time = (value: Date | null) => value?.getTime() ?? Number.POSITIVE_INFINITY;
    rows.sort(
      (left, right) =>
        Number(right.featured) - Number(left.featured) ||
        time(right.publishedAt) - time(left.publishedAt) ||
        (left.slug < right.slug ? -1 : left.slug > right.slug ? 1 : 0),
    );
    return rows.map((row) => toSummary(row as SummaryRow));
  }

  async moderation(): Promise<PropertySummary[]> {
    const rows = await this.prisma.property.findMany({
      where: { status: 'pending' },
      include: summaryInclude,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((row) => toSummary(row as SummaryRow));
  }

  async users(): Promise<DirectoryUser[]> {
    const rows = await this.prisma.user.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      role: row.role,
      fullName: row.fullName,
      phone: row.phone,
      agency: row.agency,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async setRole(id: string, role: Role): Promise<{ id: string; role: Role }> {
    const saved = await this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id } });
      if (!current) throw notFound('That user was not found.');
      if (current.role === 'admin' && role !== 'admin') {
        const others = await tx.user.count({ where: { role: 'admin', id: { not: id } } });
        if (others === 0) throw conflict('The last admin cannot be removed.');
      }
      return tx.user.update({ where: { id }, data: { role } });
    });
    return { id: saved.id, role: saved.role };
  }
}
