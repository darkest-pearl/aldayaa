import { validNewPassword, PASSWORD_GUIDANCE } from '../src/lib/password-policy.js';
import { PrismaPg } from '@prisma/adapter-pg';
// prisma/seed.js
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing. Check .env loading.");
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function main() {
  if (process.env.ADMIN_EMAIL && !validNewPassword(process.env.ADMIN_PASSWORD)) {
    throw new Error(PASSWORD_GUIDANCE);
  }

  const passwordHash = process.env.ADMIN_EMAIL ? await bcrypt.hash(process.env.ADMIN_PASSWORD, 10) : null;
  await prisma.$transaction(tx => seedDemo(tx, passwordHash));
  console.log('Database seeded successfully');
}

async function seedDemo(tx, passwordHash) {
  const restaurantId = 'demo-restaurant';
  const demo = await tx.restaurant.upsert({
    where: { id: restaurantId },
    create: { id: restaurantId, slug: restaurantId, name: 'Demo Restaurant' },
    update: {},
  });

  if (demo.slug !== restaurantId) throw new Error('Unexpected demo identity');

  // Reset only explicitly owned demo data.
  await tx.orderItem.deleteMany({ where: { restaurantId } });
  await tx.order.deleteMany({ where: { restaurantId } });
  await tx.reservation.deleteMany({ where: { restaurantId } });
  await tx.menuItem.deleteMany({ where: { restaurantId } });
  await tx.menuCategory.deleteMany({ where: { restaurantId } });
  await tx.photo.deleteMany({ where: { restaurantId } });
  await tx.galleryCategory.deleteMany({ where: { restaurantId } });

  // Menu categories
  await tx.menuCategory.createMany({
    data: [
      { name: "Starters & Mezzes", description: "Warm breads and classic dips", sortOrder: 1 },
      { name: "Salads", description: "Fresh seasonal greens", sortOrder: 2 },
      { name: "Grills & Mains", description: "Charcoal grilled meats", sortOrder: 3 },
      { name: "Sandwiches / Wraps", description: "Handheld favorites", sortOrder: 4 },
      { name: "Desserts", description: "Sweet endings", sortOrder: 5 },
      { name: "Drinks & Fresh Juices", description: "Refreshing sips", sortOrder: 6 }
    ].map(row => ({ ...row, restaurantId }))
  });

  const categories = await tx.menuCategory.findMany({ where: { restaurantId } });
  const catMap = Object.fromEntries(categories.map(c => [c.name, c.id]));

  // Menu items
  await tx.menuItem.createMany({
    data: [
      {
        name: "Hummus Bil Tahina",
        description: "Creamy chickpea dip with olive oil.",
        price: 18,
        categoryId: catMap["Starters & Mezzes"],
        recommended: true
      },
      {
        name: "Tabbouleh",
        description: "Parsley salad with bulgur, tomatoes, lemon.",
        price: 20,
        categoryId: catMap["Salads"]
      },
      {
        name: "Mixed Grill",
        description: "Kebab, shish tawook, lamb chop platter.",
        price: 65,
        categoryId: catMap["Grills & Mains"],
        recommended: true
      },
      {
        name: "Chicken Shawarma Wrap",
        description: "Garlic sauce, pickles, fries.",
        price: 22,
        categoryId: catMap["Sandwiches / Wraps"]
      },
      {
        name: "Kunafa",
        description: "Warm cheese pastry with syrup.",
        price: 24,
        categoryId: catMap["Desserts"]
      },
      {
        name: "Fresh Lemon Mint",
        description: "Cooling citrus and mint blend.",
        price: 16,
        categoryId: catMap["Drinks & Fresh Juices"]
      }
    ].map(row => ({ ...row, restaurantId }))
  });

  // Gallery categories
  await tx.galleryCategory.createMany({
    data: [
      { name: "Food" },
      { name: "Interior" },
      { name: "Events & Vibes" }
    ].map(row => ({ ...row, restaurantId }))
  });

  const galleryCategories = await tx.galleryCategory.findMany({ where: { restaurantId } });
  const gMap = Object.fromEntries(galleryCategories.map(c => [c.name, c.id]));

  // Photos
  await tx.photo.createMany({
    data: [
      {
        title: "Grill Flames",
        description: "Smoky grills in action.",
        imageUrl: "/images/food-grill.jpg",
        categoryId: gMap["Food"]
      },
      {
        title: "Colorful Mezze",
        description: "Spread of mezze favorites.",
        imageUrl: "/images/food-mezze.jpg",
        categoryId: gMap["Food"]
      },
      {
        title: "Dining Room",
        description: "Cozy interior seating.",
        imageUrl: "/images/interior-1.jpg",
        categoryId: gMap["Interior"]
      },
      {
        title: "Family Time",
        description: "Families dining together.",
        imageUrl: "/images/vibes-family.jpg",
        categoryId: gMap["Events & Vibes"]
      }
    ].map(row => ({ ...row, restaurantId }))
  });

  // Admin user
  if (passwordHash) {
    await tx.adminUser.upsert({
      where: { email: process.env.ADMIN_EMAIL },
      update: {},
      create: {
        email: process.env.ADMIN_EMAIL,
        passwordHash,
        role: "ADMIN"
      }
    });
  }
}

main()
  .catch((e) => {
    console.error(e.message === PASSWORD_GUIDANCE ? PASSWORD_GUIDANCE : 'Seed failed');
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
