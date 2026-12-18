import {
  FactoryProvider,
  ModuleMetadata,
} from '@nestjs/common';

import { ISsoOptions } from './sso-options.interface';

export interface ISsoModuleAsyncOptions
  extends Pick<ModuleMetadata, 'imports'> {
  useFactory: (
    ...args: any[]
  ) => ISsoOptions | Promise<ISsoOptions>;

  inject?: FactoryProvider['inject'];
}