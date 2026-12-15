import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { UsersRepository } from '../users/users.repository.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { readJwtKeys } from './keys.js';
import { RevocationService } from './revocation.service.js';
import { SessionsRepository } from './sessions.repository.js';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => {
        const keys = readJwtKeys(env.JWT_PRIVATE_KEY_FILE, env.JWT_PUBLIC_KEY_FILE);
        return {
          privateKey: keys.privateKey,
          publicKey: keys.publicKey,
          signOptions: {
            algorithm: 'ES256',
            expiresIn: env.ACCESS_TOKEN_TTL_SEC,
            issuer: env.JWT_ISSUER,
            audience: env.JWT_AUDIENCE,
          },
          // Алгоритм задан жёстко: токен с alg=none или HS256 не будет принят.
          verifyOptions: {
            algorithms: ['ES256'],
            issuer: env.JWT_ISSUER,
            audience: env.JWT_AUDIENCE,
          },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, SessionsRepository, RevocationService, UsersRepository],
  exports: [JwtModule, RevocationService, SessionsRepository, UsersRepository],
})
export class AuthModule {}
