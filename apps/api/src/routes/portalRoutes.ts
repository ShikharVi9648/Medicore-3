import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { adminRouter } from './adminRoutes';
import { appointmentsRouter } from './appointmentsRoutes';
import { billingRouter } from './billingRoutes';
import { encountersRouter } from './encountersRoutes';
import { labsRouter } from './labsRoutes';
import { patientsRouter } from './patientsRoutes';
import { prescriptionsRouter } from './prescriptionsRoutes';
import { providersRouter } from './providersRoutes';

export const portalRouter = Router();

portalRouter.use(authenticate);
portalRouter.use(patientsRouter);
portalRouter.use(providersRouter);
portalRouter.use(appointmentsRouter);
portalRouter.use(encountersRouter);
portalRouter.use(prescriptionsRouter);
portalRouter.use(labsRouter);
portalRouter.use(billingRouter);
portalRouter.use(adminRouter);
