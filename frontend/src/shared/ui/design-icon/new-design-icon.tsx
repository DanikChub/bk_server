/* eslint-disable @next/next/no-img-element */
export function NewDesignIcon({file,className='',directory='new'}:{file:string;className?:string;directory?:'new'|'client'}){
  return <img src={`/design/${directory}/${file}`} className={`new-design-icon ${className}`} alt="" aria-hidden="true"/>;
}
