import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

// Habilita `.openapi()` nos schemas (metadados para a documentação Swagger)
extendZodWithOpenApi(z);

export { z };
