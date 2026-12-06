import { StorySlidesManager } from '@/views/stories/ui/stories-manager';
export default async function Page({params}:{params:Promise<{id:string}>}){const {id}=await params;return <StorySlidesManager storyId={id}/>;}
