import React from 'react';
import { Redirect } from 'expo-router';
import { familyWeb } from '../src/FamilyRelated';
import { Library } from '../src/web/pages';

export default function LibraryScreen() {
  return familyWeb ? <Library /> : <Redirect href={{ pathname: '/', params: { browse: '1' } }} />;
}
