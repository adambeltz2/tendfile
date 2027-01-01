import type * as CalendarModule from './calendar';
import type * as ChangelogModule from './changelog';
import type * as ExploreModule from './explore';
import type * as GuideModule from './guide';
import type * as HealthModule from './health';
import type * as PeopleModule from './people';
import type * as SettingsModule from './settings';
import type * as TagsModule from './tags';
import type * as TemplatesModule from './templates';
import type * as TopicsModule from './topics';

/**
 * The screens opened from the ⋯ menu are loaded the first time they are asked for, so the first page is lighter (What is new alone holds
 * the whole change log). `go()` loads one before it is drawn; until then its entry here is undefined, so use `screens.x?.` where it may not be.
 */
export const screens: {
  calendar?: typeof CalendarModule;
  changelog?: typeof ChangelogModule;
  explore?: typeof ExploreModule;
  guide?: typeof GuideModule;
  health?: typeof HealthModule;
  people?: typeof PeopleModule;
  settings?: typeof SettingsModule;
  tags?: typeof TagsModule;
  templates?: typeof TemplatesModule;
  topics?: typeof TopicsModule;
} = {};

export async function loadScreen(id: string): Promise<void> {
  switch (id) {
    case 'calendar':
      screens.calendar ??= await import('./calendar');
      break;
    case 'changelog':
      screens.changelog ??= await import('./changelog');
      break;
    case 'explore':
      screens.explore ??= await import('./explore');
      break;
    case 'guide':
      screens.guide ??= await import('./guide');
      break;
    case 'health':
      screens.health ??= await import('./health');
      break;
    case 'people':
      screens.people ??= await import('./people');
      break;
    case 'settings':
      screens.settings ??= await import('./settings');
      break;
    case 'tags':
      screens.tags ??= await import('./tags');
      break;
    case 'templates':
      screens.templates ??= await import('./templates');
      break;
    case 'topics':
      screens.topics ??= await import('./topics');
      break;
  }
}
