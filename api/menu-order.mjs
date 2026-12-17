import {productionAdmin} from './_roles.mjs';
import { get, put } from '@vercel/blob';
import { createMenuHandler } from './_menu-order.mjs';
export default createMenuHandler({ get, put }, () => process.env.MENU_ADMIN_PASSWORD, Date.now, productionAdmin);
