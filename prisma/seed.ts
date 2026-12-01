import { PrismaClient } from '@prisma/client';
import { ensureSystemCatalog } from '../lib/bootstrap';
import { hashPassword } from '../lib/password';

const prisma = new PrismaClient();

async function main() {
  console.log('Bootstrapping ArthoVista RBAC departments, roles, permissions, and workspace settings...');
  await ensureSystemCatalog();

  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const adminName = process.env.SEED_ADMIN_NAME?.trim() || 'Workspace Admin';

  if (adminEmail && adminPassword) {
    const existing = await prisma.user.findUnique({ where: { email: adminEmail } });
    if (!existing) {
      const adminRole = await prisma.role.findUnique({ where: { name: 'ADMIN' } });
      const adminDept = await prisma.department.findUnique({ where: { name: 'Admin' } });

      if (adminRole && adminDept) {
        const initials = adminName
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part[0]?.toUpperCase() ?? '')
          .join('') || 'WA';

        await prisma.user.create({
          data: {
            name: adminName,
            email: adminEmail,
            passwordHash: hashPassword(adminPassword),
            loginRole: 'Admin',
            roleTitle: 'Workspace Administrator',
            roleId: adminRole.id,
            departmentId: adminDept.id,
            status: 'ACTIVE',
            availability: 'Available',
            avatarColor: '#635BDB',
            initials,
            location: 'Headquarters',
            joinedDate: new Date().toISOString().slice(0, 10),
            bio: 'Workspace Administrator',
          },
        });
        console.log(`Created initial Admin user: ${adminEmail}`);
      }
    }
  }

  console.log('Database catalog ready.');
}

main()
  .catch((err) => {
    console.error('Database seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
