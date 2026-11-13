import fs from 'fs';
import path from 'path';

const modules = [
  { name: 'users', title: 'Users' },
  { name: 'destinations', title: 'Destinations' },
  { name: 'social', title: 'Social' },
  { name: 'messaging', title: 'Messaging' },
  { name: 'agencies', title: 'Agencies' },
  { name: 'properties', title: 'Properties' },
  { name: 'bookings', title: 'Bookings' },
  { name: 'payments', title: 'Payments' },
];

const baseDir = path.resolve('server/src/modules');

for (const mod of modules) {
  const dir = path.join(baseDir, mod.name);
  fs.mkdirSync(dir, { recursive: true });

  // 1. Types
  const typesContent = `export interface ${mod.title}Item {
  id: string;
  createdAt: Date;
  updatedAt: Date;
}
`;
  fs.writeFileSync(path.join(dir, `${mod.name}.types.ts`), typesContent);

  // 2. Model
  const modelContent = `import mongoose, { Schema, Document } from 'mongoose';

export interface I${mod.title}Document extends Document {
  name?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ${mod.title}Schema = new Schema<I${mod.title}Document>(
  {
    name: { type: String },
  },
  { timestamps: true }
);

export const ${mod.title}Model =
  mongoose.models.${mod.title} || mongoose.model<I${mod.title}Document>('${mod.title}', ${mod.title}Schema);
`;
  fs.writeFileSync(path.join(dir, `${mod.name}.model.ts`), modelContent);

  // 3. Validation
  const validationContent = `import { z } from 'zod';

export const ${mod.title}QuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().default(20),
});
`;
  fs.writeFileSync(path.join(dir, `${mod.name}.validation.ts`), validationContent);

  // 4. Repository
  const repositoryContent = `import { ${mod.title}Model, type I${mod.title}Document } from './${mod.name}.model.js';

export class ${mod.title}Repository {
  public async findById(id: string): Promise<I${mod.title}Document | null> {
    return ${mod.title}Model.findById(id).exec();
  }
}

export const ${mod.name}Repository = new ${mod.title}Repository();
`;
  fs.writeFileSync(path.join(dir, `${mod.name}.repository.ts`), repositoryContent);

  // 5. Service
  const serviceContent = `import { ${mod.name}Repository, ${mod.title}Repository } from './${mod.name}.repository.js';

export class ${mod.title}Service {
  constructor(private readonly repository: ${mod.title}Repository = ${mod.name}Repository) {}

  public getStatus(): { operational: boolean; module: string } {
    void this.repository;
    return { operational: true, module: '${mod.name}' };
  }
}

export const ${mod.name}Service = new ${mod.title}Service();
`;
  fs.writeFileSync(path.join(dir, `${mod.name}.service.ts`), serviceContent);

  // 6. Controller
  const controllerContent = `import type { Request, Response, NextFunction } from 'express';
import { ${mod.name}Service, ${mod.title}Service } from './${mod.name}.service.js';
import { HTTP_STATUS } from '@keram/constants';

export class ${mod.title}Controller {
  constructor(private readonly service: ${mod.title}Service = ${mod.name}Service) {}

  public getStatus = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getStatus();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: '${mod.title} module operational',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const ${mod.name}Controller = new ${mod.title}Controller();
`;
  fs.writeFileSync(path.join(dir, `${mod.name}.controller.ts`), controllerContent);

  // 7. Routes
  const routesContent = `import { Router } from 'express';
import { ${mod.name}Controller } from './${mod.name}.controller.js';

const router = Router();

// GET /api/v1/${mod.name} (Placeholder route)
router.get('/', ${mod.name}Controller.getStatus);

export const ${mod.name}Routes = router;
`;
  fs.writeFileSync(path.join(dir, `${mod.name}.routes.ts`), routesContent);

  // 8. Index
  const indexContent = `export * from './${mod.name}.types.js';
export * from './${mod.name}.model.js';
export * from './${mod.name}.validation.js';
export * from './${mod.name}.repository.js';
export * from './${mod.name}.service.js';
export * from './${mod.name}.controller.js';
export * from './${mod.name}.routes.js';
`;
  fs.writeFileSync(path.join(dir, 'index.ts'), indexContent);
}

console.log('✅ Generated 8 feature modules with complete layered architecture.');
