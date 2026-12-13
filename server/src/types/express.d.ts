import type { AuthenticatedUser } from '../modules/auth/auth.types.js';
import type { ITouristProfileDocument } from '../modules/users/tourist-profile.model.js';
import type { IBusinessProfileDocument } from '../modules/users/business-profile.model.js';
import type { IAdminProfileDocument } from '../modules/users/admin-profile.model.js';
import type { IAgencyDocument } from '../modules/agencies/agency.types.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      touristProfile?: ITouristProfileDocument;
      businessProfile?: IBusinessProfileDocument;
      adminProfile?: IAdminProfileDocument;
      agency?: IAgencyDocument;
    }
  }
}
